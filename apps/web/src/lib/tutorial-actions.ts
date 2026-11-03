"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { fetchCurrentProfile } from "@/lib/auth/require-role";
import { FEEDBACK_REASONS } from "@/lib/tutorials-shared";
import { panelOf } from "@/lib/tutorials";

// What a viewer does with a lesson: open it, watch it (progress), rate it.

async function viewer() {
  const profile = await fetchCurrentProfile();
  return profile && panelOf(profile) ? profile : null;
}
const isId = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

export async function recordTutorialView(lessonId: string, source: "learn" | "watch", pagePath?: string) {
  const p = await viewer();
  if (!p || !isId(lessonId)) return;
  await createAdminClient().from("tutorial_views").insert({ lesson_id: lessonId, profile_id: p.id, source: source === "watch" ? "watch" : "learn", page_path: pagePath?.slice(0, 200) ?? null });
}

/** Saves where the viewer is; `done` marks the lesson finished (never un-finishes it). */
export async function saveTutorialProgress(lessonId: string, positionSec: number, done: boolean) {
  const p = await viewer();
  if (!p || !isId(lessonId)) return;
  const db = createAdminClient();
  const { data: prev } = await db.from("tutorial_progress").select("completed_at").eq("profile_id", p.id).eq("lesson_id", lessonId).maybeSingle();
  await db.from("tutorial_progress").upsert({
    profile_id: p.id,
    lesson_id: lessonId,
    position_sec: Math.max(0, Math.min(36_000, Math.round(positionSec) || 0)),
    completed_at: prev?.completed_at ?? (done ? new Date().toISOString() : null),
    updated_at: new Date().toISOString(),
  });
}

export async function sendTutorialFeedback(lessonId: string, helpful: boolean, reasons: string[] = [], note = ""): Promise<{ ok: boolean }> {
  const p = await viewer();
  if (!p || !isId(lessonId)) return { ok: false };
  await createAdminClient().from("tutorial_feedback").insert({
    lesson_id: lessonId,
    profile_id: p.id,
    helpful: !!helpful,
    reasons: reasons.filter((r) => (FEEDBACK_REASONS as readonly string[]).includes(r)),
    note: note.trim().slice(0, 1000) || null,
  });
  return { ok: true };
}
