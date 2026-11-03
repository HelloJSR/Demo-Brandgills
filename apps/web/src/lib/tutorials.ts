import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { NAV_CONFIG } from "@/lib/nav-config";
import { isTrialPlanName } from "@/lib/trial";
import { orgLabel } from "@/lib/portal";
import { nowMs } from "@/lib/format";
import type { Profile } from "@brandgills/shared";
import {
  DEFAULT_FILTERS,
  lessonVisibleTo,
  normalizePath,
  parseSettings,
  type LessonFilters,
  type TutorialCourse,
  type TutorialLesson,
  type TutorialPanel,
  type TutorialSettings,
} from "@/lib/tutorials-shared";

// Tutorials — server side: settings, the pages of each portal, who sees which
// lesson, and the data behind the Learn page and the "Watch how" buttons.

const LESSON_COLS = "id, course_id, title, video_url, provider, duration_sec, thumbnail_url, audience, filters, steps, captions, try_path, watch_paths, status, publish_at, sort_order, updated_at";
export { LESSON_COLS };

export const getTutorialSettings = cache(async (): Promise<TutorialSettings> => {
  const { data } = await createAdminClient().from("tutorial_settings").select("data").eq("id", 1).maybeSingle();
  return parseSettings(data?.data);
});

/** Pages of a portal (from its sidebar) that can get a "Watch how" button or a "Try it now" link. */
export function portalPages(panel: TutorialPanel): { path: string; label: string }[] {
  const nav = NAV_CONFIG[panel === "agency" ? "brand" : panel] ?? [];
  const out: { path: string; label: string }[] = [];
  for (const s of nav)
    for (const it of s.items) {
      if (it.href.endsWith("/learn")) continue;
      out.push({ path: it.href, label: it.label });
      for (const sub of it.subItems ?? []) if (sub.href) out.push({ path: sub.href, label: `${it.label} › ${sub.label}` });
    }
  return out;
}

/** Which tutorial panel a signed-in account belongs to. */
export function panelOf(profile: Pick<Profile, "account_type" | "metadata">): TutorialPanel | null {
  if (profile.account_type === "creator") return "creator";
  if (profile.account_type === "sales") return "sales";
  if (profile.account_type === "brand") return orgLabel(profile) === "Agency" ? "agency" : "brand";
  return null;
}

export const toLesson = (r: Record<string, unknown>): TutorialLesson => ({
  ...(r as unknown as TutorialLesson),
  audience: (r.audience as TutorialPanel[]) ?? [],
  filters: { ...DEFAULT_FILTERS, ...((r.filters as Partial<LessonFilters>) ?? {}) },
  steps: Array.isArray(r.steps) ? (r.steps as TutorialLesson["steps"]) : [],
  captions: (r.captions as TutorialLesson["captions"]) ?? {},
  watch_paths: (r.watch_paths as string[]) ?? [],
});

/** Facts about the viewer that the lesson filters look at. */
async function viewerFacts(profile: Profile) {
  const now = nowMs();
  const active = !!profile.membership_plan && !!profile.membership_expires_at && new Date(profile.membership_expires_at).getTime() > now;
  let verified = profile.status === "active";
  if (profile.account_type === "creator") {
    const { data } = await createAdminClient().from("creator_profiles").select("verification_status").eq("profile_id", profile.id).maybeSingle();
    verified = data?.verification_status === "verified";
  }
  return {
    trial: active && isTrialPlanName(profile.membership_plan),
    paid: active && !isTrialPlanName(profile.membership_plan),
    isNew: now - new Date(profile.created_at).getTime() < 30 * 86_400_000,
    verified,
    country: (profile.country ?? "").toUpperCase(),
  };
}
type Facts = Awaited<ReturnType<typeof viewerFacts>>;

function matches(f: LessonFilters, v: Facts): boolean {
  if (f.plan === "free" && (v.paid || v.trial)) return false;
  if (f.plan === "paid" && !v.paid) return false;
  if (f.plan === "trial" && !v.trial) return false;
  if (f.users === "new" && !v.isNew) return false;
  if (f.users === "unverified" && v.verified) return false;
  if (f.country && f.country !== "all" && f.country.toUpperCase() !== v.country) return false;
  return true;
}

/** Everything the Learn page needs for this viewer. */
export async function getLearnData(profile: Profile) {
  const panel = panelOf(profile);
  const settings = await getTutorialSettings();
  if (!panel) return null;
  const db = createAdminClient();
  const now = nowMs();
  const [{ data: courseRows }, { data: lessonRows }, facts] = await Promise.all([
    // Every visible course — a lesson ticked for this panel can sit in another panel's course.
    db.from("tutorial_courses").select("id, panel, title, blurb, icon, visible, sort_order").is("deleted_at", null).eq("visible", true).order("sort_order"),
    db.from("tutorial_lessons").select(LESSON_COLS).is("deleted_at", null).contains("audience", [panel]).in("status", ["published", "scheduled"]).order("sort_order"),
    viewerFacts(profile),
  ]);
  const lessons = (lessonRows ?? []).map(toLesson).filter((l) => lessonVisibleTo(l, panel, now) && matches(l.filters, facts));
  // This portal's own courses first (agencies: Brand then Agency), then any other course that holds a lesson for it.
  const own = panel === "agency" ? ["brand", "agency"] : [panel];
  const rank = (c: TutorialCourse) => (own.includes(c.panel) ? own.indexOf(c.panel) : 10);
  const courses = ((courseRows ?? []) as TutorialCourse[])
    .sort((a, b) => rank(a) - rank(b) || a.sort_order - b.sort_order)
    .map((c) => ({ ...c, lessons: lessons.filter((l) => l.course_id === c.id) }))
    .filter((c) => c.lessons.length);
  const ids = courses.flatMap((c) => c.lessons.map((l) => l.id));
  const { data: prog } = ids.length ? await db.from("tutorial_progress").select("lesson_id, position_sec, completed_at").eq("profile_id", profile.id).in("lesson_id", ids) : { data: [] };
  const progress = Object.fromEntries(((prog ?? []) as { lesson_id: string; position_sec: number; completed_at: string | null }[]).map((p) => [p.lesson_id, { pos: p.position_sec, done: !!p.completed_at }]));
  return { panel, settings, courses, progress };
}

export type WatchHelp = { id: string; title: string; duration_sec: number; provider: TutorialLesson["provider"]; video_url: string; steps: TutorialLesson["steps"]; captions: TutorialLesson["captions"]; try_path: string | null };

/** Path → the lesson behind that page's "Watch how" button, for this viewer. */
export async function getWatchHelp(profile: Profile): Promise<{ map: Record<string, WatchHelp>; tips: boolean; tipsOff: string[]; panel: TutorialPanel; learnBase: string; helpful: boolean; lang: string } | null> {
  const panel = panelOf(profile);
  if (!panel) return null;
  const settings = await getTutorialSettings();
  if (!settings.panels[panel].learn) return null;
  const { data } = await createAdminClient().from("tutorial_lessons").select(LESSON_COLS).is("deleted_at", null).contains("audience", [panel]).in("status", ["published", "scheduled"]).neq("watch_paths", "{}");
  const rows = (data ?? []).map(toLesson);
  if (!rows.length) return { map: {}, tips: false, tipsOff: [], panel, learnBase: "", helpful: settings.helpful, lang: settings.lang };
  const facts = await viewerFacts(profile);
  const now = nowMs();
  const map: Record<string, WatchHelp> = {};
  for (const l of rows) {
    if (!lessonVisibleTo(l, panel, now) || !matches(l.filters, facts)) continue;
    for (const p of l.watch_paths) map[normalizePath(p)] = { id: l.id, title: l.title, duration_sec: l.duration_sec, provider: l.provider, video_url: l.video_url, steps: l.steps, captions: l.captions, try_path: l.try_path };
  }
  return { map, tips: settings.panels[panel].tips, tipsOff: settings.tipsOff, panel, learnBase: "", helpful: settings.helpful, lang: settings.lang };
}
