import { createAdminClient } from "@/lib/supabase/admin";
import { getTutorialSettings, LESSON_COLS, portalPages, toLesson } from "@/lib/tutorials";
import { nowMs } from "@/lib/format";
import { displayName } from "@/lib/admin/data";
import { orgLabel } from "@/lib/portal";
import { TUTORIAL_PANELS, type TutorialCourse, type TutorialPanel } from "@/lib/tutorials-shared";
import { TutorialsAdmin } from "./TutorialsAdmin";
import type { AdminLessonRow, FeedbackRow, TutorialAnalytics } from "./ui";
import type { HistoryEntry } from "@/components/admin/TrialPanels";

// Data for Admin → Content & Support → Tutorials (lessons, courses, the
// "Watch how" page map, feedback, analytics, settings); the page is app/admin/tutorials.

const DAY = 86_400_000;

export async function TutorialsAdminPage({ sp, adminRole }: { sp: { tab?: string; period?: string }; adminRole: string | null }) {
  const settings = await getTutorialSettings();
  const role = adminRole;
  const canEdit = !role || role === "super" || !!settings.roles[role as keyof typeof settings.roles];
  const db = createAdminClient();
  const now = nowMs();
  const period = [7, 30, 90].includes(Number(sp.period)) ? Number(sp.period) : 30;
  const since = new Date(now - period * DAY).toISOString();
  const before = new Date(now - 2 * period * DAY).toISOString();

  const [{ data: courseRows, error: courseErr }, { data: lessonRows }, { data: progRows }, { data: fbRows }, { data: viewRows }, { data: prevViews }, { data: logRows }] = await Promise.all([
    db.from("tutorial_courses").select("id, panel, title, blurb, icon, visible, sort_order").is("deleted_at", null).order("sort_order"),
    db.from("tutorial_lessons").select(LESSON_COLS).is("deleted_at", null).order("sort_order"),
    db.from("tutorial_progress").select("lesson_id, position_sec, completed_at").limit(20000),
    db.from("tutorial_feedback").select("id, lesson_id, profile_id, helpful, reasons, note, fixed_at, created_at").order("created_at", { ascending: false }).limit(2000),
    db.from("tutorial_views").select("lesson_id, profile_id, source, created_at").gte("created_at", since).limit(50000),
    db.from("tutorial_views").select("lesson_id, profile_id").gte("created_at", before).lt("created_at", since).limit(50000),
    db.from("admin_audit_log").select("id, admin_id, action, metadata, created_at").like("action", "tutorial.%").order("created_at", { ascending: false }).limit(40),
  ]);
  const missingTables = !!courseErr;

  const courses = ((courseRows ?? []) as TutorialCourse[]).sort((a, b) => TUTORIAL_PANELS.indexOf(a.panel) - TUTORIAL_PANELS.indexOf(b.panel) || a.sort_order - b.sort_order);
  const lessons = (lessonRows ?? []).map(toLesson);
  const prog = (progRows ?? []) as { lesson_id: string; position_sec: number; completed_at: string | null }[];
  const fbs = (fbRows ?? []) as { id: string; lesson_id: string; profile_id: string | null; helpful: boolean; reasons: string[]; note: string | null; fixed_at: string | null; created_at: string }[];
  const views = (viewRows ?? []) as { lesson_id: string; profile_id: string | null; source: string; created_at: string }[];
  const prev = (prevViews ?? []) as { lesson_id: string; profile_id: string | null }[];

  // Per-lesson numbers.
  const rows: AdminLessonRow[] = lessons.map((l) => {
    const p = prog.filter((x) => x.lesson_id === l.id);
    const done = p.filter((x) => x.completed_at).length;
    const f = fbs.filter((x) => x.lesson_id === l.id);
    const stopped = p.filter((x) => !x.completed_at && x.position_sec > 0).map((x) => x.position_sec).sort((a, b) => a - b);
    return {
      ...l,
      views: views.filter((v) => v.lesson_id === l.id).length,
      comp: p.length ? Math.round((done / p.length) * 100) : null,
      up: f.length ? Math.round((f.filter((x) => x.helpful).length / f.length) * 100) : null,
      dropAt: stopped.length >= 3 ? stopped[Math.floor(stopped.length / 2)] : null,
      openNotes: f.filter((x) => !x.helpful && !x.fixed_at).length,
    };
  });

  // Who wrote the notes and who watched (names + panel).
  const peopleIds = [...new Set([...fbs.filter((f) => !f.helpful).map((f) => f.profile_id), ...views.map((v) => v.profile_id)].filter(Boolean) as string[])].slice(0, 3000);
  const people = new Map<string, { name: string; panel: TutorialPanel | null }>();
  for (let i = 0; i < peopleIds.length; i += 300) {
    const { data } = await db.from("profiles").select("id, full_name, business_name, username, account_type, metadata").in("id", peopleIds.slice(i, i + 300));
    for (const p of (data ?? []) as { id: string; full_name: string | null; business_name: string | null; username: string | null; account_type: string; metadata: Record<string, unknown> }[]) {
      const panel: TutorialPanel | null = p.account_type === "creator" ? "creator" : p.account_type === "sales" ? "sales" : p.account_type === "brand" ? (orgLabel(p) === "Agency" ? "agency" : "brand") : null;
      people.set(p.id, { name: displayName(p), panel });
    }
  }
  const ago = (iso: string) => {
    const m = Math.floor((now - new Date(iso).getTime()) / 60_000);
    if (m < 60) return m < 1 ? "just now" : `${m}m ago`;
    if (m < 1440) return `${Math.floor(m / 60)}h ago`;
    const d = Math.floor(m / 1440);
    return d < 14 ? `${d} day${d > 1 ? "s" : ""} ago` : new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  };
  const feedback: FeedbackRow[] = fbs
    .filter((f) => !f.helpful && lessons.some((l) => l.id === f.lesson_id))
    .map((f) => ({ id: f.id, lessonId: f.lesson_id, reasons: f.reasons ?? [], note: f.note, who: (f.profile_id && people.get(f.profile_id)?.name) || "Someone", panel: (f.profile_id && people.get(f.profile_id)?.panel) || null, when: ago(f.created_at), fixed: !!f.fixed_at }));

  // Analytics.
  const days = Array.from({ length: period }, (_, i) => {
    const start = now - (period - i) * DAY;
    return views.filter((v) => { const t = new Date(v.created_at).getTime(); return t >= start && t < start + DAY; }).length;
  });
  const learners = new Set(views.map((v) => v.profile_id).filter(Boolean));
  const byPanel = Object.fromEntries(TUTORIAL_PANELS.map((p) => [p, 0])) as Record<TutorialPanel, number>;
  for (const id of learners) { const pn = people.get(id as string)?.panel; if (pn) byPanel[pn]++; }
  const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : null);
  const analytics: TutorialAnalytics = {
    period,
    learners: learners.size,
    learnersDelta: pct(learners.size, new Set(prev.map((v) => v.profile_id).filter(Boolean)).size),
    views: views.length,
    viewsDelta: pct(views.length, prev.length),
    watchOpens: views.filter((v) => v.source === "watch").length,
    comp: prog.length ? Math.round((prog.filter((p) => p.completed_at).length / prog.length) * 100) : null,
    up: fbs.length ? Math.round((fbs.filter((f) => f.helpful).length / fbs.length) * 100) : null,
    days,
    byPanel,
  };

  // History.
  const logs = (logRows ?? []) as { id: string; admin_id: string; action: string; metadata: Record<string, unknown>; created_at: string }[];
  const { data: admins } = logs.length ? await db.from("profiles").select("id, full_name, username").in("id", [...new Set(logs.map((l) => l.admin_id))]) : { data: [] };
  const adminName = new Map(((admins ?? []) as { id: string; full_name: string | null; username: string | null }[]).map((a) => [a.id, a.full_name || a.username || "Admin"]));
  const WHAT: Record<string, string> = {
    "tutorial.lesson_create": "Created a lesson", "tutorial.lesson_edit": "Edited a lesson", "tutorial.publish": "Published lessons", "tutorial.unpublish": "Moved lessons to drafts",
    "tutorial.move": "Moved lessons to another course", "tutorial.delete": "Deleted lessons", "tutorial.restore": "Restored lessons", "tutorial.duplicate": "Duplicated a lesson",
    "tutorial.reorder": "Changed the lesson order", "tutorial.course_create": "Created a course", "tutorial.course_edit": "Edited a course", "tutorial.course_show": "Showed a course",
    "tutorial.course_hide": "Hid a course", "tutorial.course_delete": "Deleted a course", "tutorial.course_restore": "Restored a course", "tutorial.course_reorder": "Changed the course order",
    "tutorial.watch_page": "Changed a “Watch how” page", "tutorial.feedback_fixed": "Marked feedback as fixed", "tutorial.feedback_reopen": "Reopened feedback", "tutorial.settings": "Changed Tutorials settings",
  };
  const history: HistoryEntry[] = logs.map((l) => {
    const m = l.metadata as { title?: string; count?: number; path?: string };
    const extra = m.title ? ` — “${m.title}”` : m.count ? ` (${m.count})` : m.path ? ` — ${m.path}` : "";
    return { id: l.id, who: adminName.get(l.admin_id) ?? "Admin", when: new Date(l.created_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }), what: `${WHAT[l.action] ?? "Changed tutorials"}${extra}` };
  });

  const pages = Object.fromEntries(TUTORIAL_PANELS.map((p) => [p, portalPages(p)])) as Record<TutorialPanel, { path: string; label: string }[]>;

  return (
    <TutorialsAdmin
      initialTab={sp.tab ?? "lessons"}
      courses={courses}
      lessons={rows}
      feedback={feedback}
      analytics={analytics}
      settings={settings}
      pages={pages}
      history={history}
      canEdit={canEdit}
      isSuper={!role || role === "super"}
      missingTables={missingTables}
      now={now}
    />
  );
}
