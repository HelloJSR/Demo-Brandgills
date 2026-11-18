"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { getTutorialSettings } from "@/lib/tutorials";
import {
  CAPTION_LANGS,
  COURSE_ICONS,
  FILTER_OPTIONS,
  LESSON_STATUSES,
  TUTORIAL_PANELS,
  parseSettings,
  parseVideoUrl,
  type Captions,
  type LessonFilters,
  type LessonStatus,
  type Step,
  type TutorialPanel,
  type TutorialSettings,
  type VideoProvider,
} from "@/lib/tutorials-shared";

// Admin → Tutorials: every change goes through here, is checked against the
// admin's role (Settings → "Who can edit tutorials") and lands in the audit log.

export type TutorialResult = { ok: true; id?: string } | { ok: false; error: string };

async function editor() {
  const admin = await requireRole("admin");
  const role = admin.admin_role ?? null;
  if (role && role !== "super") {
    const s = await getTutorialSettings();
    if (!s.roles[role as keyof TutorialSettings["roles"]]) throw new Error("Your admin role can't edit tutorials.");
  }
  return admin;
}
function refresh() {
  revalidatePath("/admin/tutorials");
  for (const p of ["/brand", "/creator", "/sales"]) revalidatePath(p, "layout");
}
const isId = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);
const ids = (list: unknown) => (Array.isArray(list) ? list.filter(isId).slice(0, 500) : []);
const clean = (s: unknown, max: number) => String(s ?? "").trim().slice(0, max);
const fail = (e: unknown): TutorialResult => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong — please try again." });
const isPath = (p: unknown): p is string => typeof p === "string" && /^\/(brand|creator|sales)(\/[\w-]+)*$/.test(p);

/* ---------------- lessons ---------------- */

export interface LessonInput {
  id?: string;
  course_id: string;
  title: string;
  video_url: string;
  duration_sec: number;
  thumbnail_url?: string | null;
  audience: TutorialPanel[];
  filters: LessonFilters;
  steps: Step[];
  captions: Captions;
  try_path: string | null;
  watch_paths: string[];
  status: LessonStatus;
  publish_at: string | null;
}

export async function saveLesson(input: LessonInput): Promise<TutorialResult> {
  try {
    const admin = await editor();
    const title = clean(input.title, 140);
    if (!title) return { ok: false, error: "Give the lesson a title." };
    if (!isId(input.course_id)) return { ok: false, error: "Choose which guide it belongs to." };
    // No video link = a text guide (steps only).
    const videoUrl = String(input.video_url ?? "").trim();
    const video = videoUrl ? parseVideoUrl(videoUrl) : null;
    if (videoUrl && !video) return { ok: false, error: "Use a YouTube, Vimeo, Loom, Google Drive or video-file link (https), or leave it empty for a text guide." };
    const audience = (input.audience ?? []).filter((a): a is TutorialPanel => (TUTORIAL_PANELS as readonly string[]).includes(a));
    if (!audience.length) return { ok: false, error: "Choose at least one panel." };
    const duration = video ? Math.round(Number(input.duration_sec) || 0) : 0;
    if (video && (duration < 5 || duration > 4 * 3600)) return { ok: false, error: "Add the video length (e.g. 2:35)." };
    const status = (LESSON_STATUSES as readonly string[]).includes(input.status) ? input.status : "draft";
    let publishAt: string | null = null;
    if (status === "scheduled") {
      const t = input.publish_at ? new Date(input.publish_at) : null;
      if (!t || Number.isNaN(t.getTime())) return { ok: false, error: "Pick when it should go live." };
      publishAt = t.toISOString();
    }
    const filters: LessonFilters = {
      plan: input.filters?.plan in FILTER_OPTIONS.plan.opts ? input.filters.plan : "all",
      users: input.filters?.users in FILTER_OPTIONS.users.opts ? input.filters.users : "all",
      country: /^(all|[A-Z]{2})$/.test(String(input.filters?.country)) ? String(input.filters.country) : "all",
    };
    const steps = (input.steps ?? []).map((s) => [clean(s?.[0], 80), clean(s?.[1], 300)] as Step).filter((s) => s[0] || s[1]).slice(0, 20);
    if (!steps.length) return { ok: false, error: "Add at least one step under the video." };
    const captions: Captions = {};
    for (const [lang, lines] of Object.entries(input.captions ?? {})) {
      if (!(lang in CAPTION_LANGS) || !Array.isArray(lines)) continue;
      const ok = lines.map((l) => [Math.max(0, Math.round(Number(l?.[0]) || 0)), clean(l?.[1], 400)] as [number, string]).filter((l) => l[1]).sort((a, b) => a[0] - b[0]).slice(0, 600);
      if (ok.length) captions[lang] = ok;
    }
    const watch = [...new Set((input.watch_paths ?? []).filter(isPath))].slice(0, 30);
    const row = {
      course_id: input.course_id,
      title,
      video_url: videoUrl.slice(0, 600),
      provider: video ? video.provider : "text",
      duration_sec: duration,
      thumbnail_url: typeof input.thumbnail_url === "string" && /^https:\/\//.test(input.thumbnail_url) ? input.thumbnail_url.slice(0, 600) : video?.provider === "youtube" ? `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg` : null,
      audience,
      filters,
      steps,
      captions,
      try_path: isPath(input.try_path) ? input.try_path : null,
      watch_paths: watch,
      status,
      publish_at: publishAt,
      updated_at: new Date().toISOString(),
    };
    const db = createAdminClient();
    let id = input.id;
    if (id && isId(id)) {
      const { error } = await db.from("tutorial_lessons").update(row).eq("id", id);
      if (error) return { ok: false, error: error.message };
    } else {
      const { count } = await db.from("tutorial_lessons").select("id", { count: "exact", head: true }).eq("course_id", input.course_id);
      const { data, error } = await db.from("tutorial_lessons").insert({ ...row, sort_order: (count ?? 0) * 10 + 10, created_by: admin.id }).select("id").single();
      if (error || !data) return { ok: false, error: error?.message ?? "Couldn't save the lesson." };
      id = data.id as string;
    }
    // A page has one "Watch how" video — take these pages off every other lesson.
    if (watch.length) {
      const { data: others } = await db.from("tutorial_lessons").select("id, watch_paths").neq("id", id).overlaps("watch_paths", watch);
      for (const o of (others ?? []) as { id: string; watch_paths: string[] }[]) await db.from("tutorial_lessons").update({ watch_paths: o.watch_paths.filter((p) => !watch.includes(p)) }).eq("id", o.id);
    }
    await logAdminAction(admin.id, input.id ? "tutorial.lesson_edit" : "tutorial.lesson_create", { entityType: "tutorial_lesson", entityId: id, metadata: { title, status } });
    refresh();
    return { ok: true, id };
  } catch (e) {
    return fail(e);
  }
}

export async function setLessonsStatus(lessonIds: string[], status: "published" | "draft"): Promise<TutorialResult> {
  try {
    const admin = await editor();
    const list = ids(lessonIds);
    if (!list.length) return { ok: false, error: "Nothing selected." };
    await createAdminClient().from("tutorial_lessons").update({ status: status === "published" ? "published" : "draft", publish_at: null, updated_at: new Date().toISOString() }).in("id", list);
    await logAdminAction(admin.id, status === "published" ? "tutorial.publish" : "tutorial.unpublish", { entityType: "tutorial_lesson", metadata: { count: list.length, ids: list } });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function moveLessons(lessonIds: string[], courseId: string): Promise<TutorialResult> {
  try {
    const admin = await editor();
    const list = ids(lessonIds);
    if (!list.length || !isId(courseId)) return { ok: false, error: "Choose a guide." };
    await createAdminClient().from("tutorial_lessons").update({ course_id: courseId, updated_at: new Date().toISOString() }).in("id", list);
    await logAdminAction(admin.id, "tutorial.move", { entityType: "tutorial_lesson", metadata: { count: list.length, courseId } });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Soft delete; `restore` brings them back (Undo). */
export async function deleteLessons(lessonIds: string[], restore = false): Promise<TutorialResult> {
  try {
    const admin = await editor();
    const list = ids(lessonIds);
    if (!list.length) return { ok: false, error: "Nothing selected." };
    await createAdminClient().from("tutorial_lessons").update({ deleted_at: restore ? null : new Date().toISOString() }).in("id", list);
    await logAdminAction(admin.id, restore ? "tutorial.restore" : "tutorial.delete", { entityType: "tutorial_lesson", metadata: { count: list.length, ids: list } });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function duplicateLesson(lessonId: string): Promise<TutorialResult> {
  try {
    const admin = await editor();
    if (!isId(lessonId)) return { ok: false, error: "Lesson not found." };
    const db = createAdminClient();
    const { data: l } = await db.from("tutorial_lessons").select("*").eq("id", lessonId).maybeSingle();
    if (!l) return { ok: false, error: "Lesson not found." };
    const { id: _id, created_at: _c, updated_at: _u, ...rest } = l as Record<string, unknown>;
    void _id;
    void _c;
    void _u;
    const { data, error } = await db.from("tutorial_lessons").insert({ ...rest, title: `${String(l.title).slice(0, 130)} (copy)`, status: "draft", publish_at: null, watch_paths: [], sort_order: Number(l.sort_order) + 1, created_by: admin.id }).select("id").single();
    if (error || !data) return { ok: false, error: error?.message ?? "Couldn't copy it." };
    await logAdminAction(admin.id, "tutorial.duplicate", { entityType: "tutorial_lesson", entityId: data.id as string, metadata: { title: l.title } });
    refresh();
    return { ok: true, id: data.id as string };
  } catch (e) {
    return fail(e);
  }
}

export async function reorderLessons(courseId: string, orderedIds: string[]): Promise<TutorialResult> {
  try {
    const admin = await editor();
    const list = ids(orderedIds);
    if (!isId(courseId) || !list.length) return { ok: false, error: "Nothing to reorder." };
    const db = createAdminClient();
    await Promise.all(list.map((id, i) => db.from("tutorial_lessons").update({ sort_order: (i + 1) * 10 }).eq("id", id).eq("course_id", courseId)));
    await logAdminAction(admin.id, "tutorial.reorder", { entityType: "tutorial_course", entityId: courseId });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/* ---------------- courses ---------------- */

export async function saveCourse(input: { id?: string; panel: TutorialPanel; title: string; blurb: string; icon: string }): Promise<TutorialResult> {
  try {
    const admin = await editor();
    const title = clean(input.title, 80);
    if (!title) return { ok: false, error: "Give the guide a name." };
    const panel = (TUTORIAL_PANELS as readonly string[]).includes(input.panel) ? input.panel : null;
    if (!panel) return { ok: false, error: "Choose a panel." };
    const icon = (COURSE_ICONS as string[]).includes(input.icon) ? input.icon : "rocket";
    const row = { panel, title, blurb: clean(input.blurb, 200), icon, updated_at: new Date().toISOString() };
    const db = createAdminClient();
    let id = input.id;
    if (id && isId(id)) await db.from("tutorial_courses").update(row).eq("id", id);
    else {
      const { count } = await db.from("tutorial_courses").select("id", { count: "exact", head: true }).eq("panel", panel);
      const { data, error } = await db.from("tutorial_courses").insert({ ...row, sort_order: (count ?? 0) * 10 + 10 }).select("id").single();
      if (error || !data) return { ok: false, error: error?.message ?? "Couldn't save the guide." };
      id = data.id as string;
    }
    await logAdminAction(admin.id, input.id ? "tutorial.course_edit" : "tutorial.course_create", { entityType: "tutorial_course", entityId: id, metadata: { title, panel } });
    refresh();
    return { ok: true, id };
  } catch (e) {
    return fail(e);
  }
}

export async function setCourseVisible(courseId: string, visible: boolean): Promise<TutorialResult> {
  try {
    const admin = await editor();
    if (!isId(courseId)) return { ok: false, error: "Guide not found." };
    await createAdminClient().from("tutorial_courses").update({ visible: !!visible }).eq("id", courseId);
    await logAdminAction(admin.id, visible ? "tutorial.course_show" : "tutorial.course_hide", { entityType: "tutorial_course", entityId: courseId });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteCourse(courseId: string, restore = false): Promise<TutorialResult> {
  try {
    const admin = await editor();
    if (!isId(courseId)) return { ok: false, error: "Guide not found." };
    const db = createAdminClient();
    if (!restore) {
      const { count } = await db.from("tutorial_lessons").select("id", { count: "exact", head: true }).eq("course_id", courseId).is("deleted_at", null);
      if (count) return { ok: false, error: "Move or delete its lessons first." };
    }
    await db.from("tutorial_courses").update({ deleted_at: restore ? null : new Date().toISOString() }).eq("id", courseId);
    await logAdminAction(admin.id, restore ? "tutorial.course_restore" : "tutorial.course_delete", { entityType: "tutorial_course", entityId: courseId });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function reorderCourses(panel: TutorialPanel, orderedIds: string[]): Promise<TutorialResult> {
  try {
    const admin = await editor();
    const list = ids(orderedIds);
    const db = createAdminClient();
    await Promise.all(list.map((id, i) => db.from("tutorial_courses").update({ sort_order: (i + 1) * 10 }).eq("id", id).eq("panel", panel)));
    await logAdminAction(admin.id, "tutorial.course_reorder", { entityType: "tutorial_course", metadata: { panel } });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/* ---------------- "Watch how" pages ---------------- */

/** Puts `lessonId` behind the "Watch how" button on `path` (null = no button). */
export async function setWatchPage(path: string, lessonId: string | null): Promise<TutorialResult> {
  try {
    const admin = await editor();
    if (!isPath(path)) return { ok: false, error: "Unknown page." };
    const db = createAdminClient();
    const { data: holders } = await db.from("tutorial_lessons").select("id, watch_paths").contains("watch_paths", [path]);
    for (const h of (holders ?? []) as { id: string; watch_paths: string[] }[]) await db.from("tutorial_lessons").update({ watch_paths: h.watch_paths.filter((p) => p !== path) }).eq("id", h.id);
    if (lessonId && isId(lessonId)) {
      const { data: l } = await db.from("tutorial_lessons").select("watch_paths").eq("id", lessonId).maybeSingle();
      if (l) await db.from("tutorial_lessons").update({ watch_paths: [...new Set([...((l.watch_paths as string[]) ?? []), path])] }).eq("id", lessonId);
    }
    await logAdminAction(admin.id, "tutorial.watch_page", { entityType: "tutorial_lesson", entityId: lessonId ?? undefined, metadata: { path } });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/* ---------------- feedback + settings ---------------- */

export async function setFeedbackFixed(feedbackId: string, fixed: boolean): Promise<TutorialResult> {
  try {
    const admin = await editor();
    if (!isId(feedbackId)) return { ok: false, error: "Not found." };
    await createAdminClient().from("tutorial_feedback").update({ fixed_at: fixed ? new Date().toISOString() : null }).eq("id", feedbackId);
    await logAdminAction(admin.id, fixed ? "tutorial.feedback_fixed" : "tutorial.feedback_reopen", { entityType: "tutorial_feedback", entityId: feedbackId });
    revalidatePath("/admin/tutorials");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveTutorialSettings(input: TutorialSettings): Promise<TutorialResult> {
  try {
    const admin = await editor();
    // Only a super admin decides which roles may edit.
    const current = await getTutorialSettings();
    const next = parseSettings(input);
    if (admin.admin_role && admin.admin_role !== "super") next.roles = current.roles;
    next.tipsOff = next.tipsOff.filter((k) => /^(brand|agency|creator|sales):\/[\w/-]+$/.test(k)).slice(0, 300);
    await createAdminClient().from("tutorial_settings").upsert({ id: 1, data: next, updated_at: new Date().toISOString() });
    await logAdminAction(admin.id, "tutorial.settings", { entityType: "tutorial_settings", metadata: { before: current, after: next } });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Switches the "New here?" tip for one page on or off. */
export async function setPageTip(panel: TutorialPanel, path: string, on: boolean): Promise<TutorialResult> {
  try {
    await editor();
    if (!isPath(path) || !(TUTORIAL_PANELS as readonly string[]).includes(panel)) return { ok: false, error: "Unknown page." };
    const s = await getTutorialSettings();
    const key = `${panel}:${path}`;
    const tipsOff = on ? s.tipsOff.filter((k) => k !== key) : [...new Set([...s.tipsOff, key])];
    await createAdminClient().from("tutorial_settings").upsert({ id: 1, data: { ...s, tipsOff }, updated_at: new Date().toISOString() });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/* ---------------- video details ---------------- */

/** Title, thumbnail and (where the service shares it) length of a pasted video link. */
export async function inspectVideo(url: string): Promise<{ ok: true; provider: VideoProvider; title: string | null; thumbnail: string | null; duration: number | null } | { ok: false; error: string }> {
  try {
    await editor();
    const v = parseVideoUrl(url);
    if (!v) return { ok: false, error: "That doesn't look like a video link — try YouTube, Vimeo, Loom or Google Drive." };
    const oembed: Partial<Record<VideoProvider, string>> = {
      youtube: `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${v.id}`)}`,
      vimeo: `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(`https://vimeo.com/${v.id}`)}`,
      loom: `https://www.loom.com/v1/oembed?url=${encodeURIComponent(`https://www.loom.com/share/${v.id}`)}`,
    };
    let title: string | null = null, thumbnail: string | null = v.provider === "youtube" ? `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg` : null, duration: number | null = null;
    const endpoint = oembed[v.provider];
    if (endpoint) {
      const res = await fetch(endpoint, { signal: AbortSignal.timeout(6000), cache: "no-store" }).catch(() => null);
      if (res?.ok) {
        const j = (await res.json().catch(() => ({}))) as { title?: string; thumbnail_url?: string; duration?: number };
        title = j.title ? String(j.title).slice(0, 140) : null;
        thumbnail = j.thumbnail_url && /^https:\/\//.test(j.thumbnail_url) ? j.thumbnail_url : thumbnail;
        duration = typeof j.duration === "number" && j.duration > 0 ? Math.round(j.duration) : null;
      } else if (res && res.status === 404) return { ok: false, error: "We couldn't open that video — check it's public or unlisted." };
    }
    return { ok: true, provider: v.provider, title, thumbnail, duration };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't read the video." };
  }
}
