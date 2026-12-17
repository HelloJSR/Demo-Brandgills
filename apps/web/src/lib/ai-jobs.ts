import { randomUUID } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkVideo, downloadVideo } from "@/lib/ai";
import { setupPending } from "@/lib/setup-pending";
import { AI_TOOLS } from "@brandgills/shared";

// Server-only helpers for AI Studio uses that outlive one request: refunds, saving
// generated media, and finishing video jobs. Kept out of lib/actions/ai.ts so the
// daily cron and page loads can use them without exposing them as server actions.

const MEDIA_BUCKET = "ai-media";
const VIDEO_GIVE_UP_MS = 20 * 60_000;
/** A text / image use that never reported back (server stopped mid-way). */
const STUCK_USE_MS = 30 * 60_000;

// What the user sees when a provider fails. The raw provider message (with
// its links and model names) stays in ai_usage_logs for Admin → AI Usage.
/** A photo Google won't work from: almost always a real (often famous) person in it. */
const PICTURE_REFUSED =
  "Google won't use this photo. Photos of real people, especially famous people, can't be turned into pictures or videos. Try a photo of a product, food or place.";

export function friendlyError(raw: string, withPicture = false): string {
  // Includes the provider's own account running dry (Kling: "Account balance not enough") —
  // that's BrandGills' balance with the provider, not the user's credits.
  if (/quota|billing|rate.?limit|exceeded|resource.?exhausted|429|balance|insufficient|not enough|arrear|payment required|402|no credits remaining|add credits/i.test(raw)) {
    return "This AI tool has reached its usage limit for now. Please try again later — BrandGills has been notified.";
  }
  if (/high demand|overloaded|unavailable|try again later|503/i.test(raw)) return "The AI is busy right now. Please try again in a minute.";
  // Key and access problems first: Google words some of them "… are blocked" too.
  if (/api.?key|permission|unauthori[sz]ed|service_blocked|\b40[13]\b/i.test(raw)) return "The AI service isn't set up correctly yet. BrandGills has been notified.";
  // With a photo, a safety stop (Google often says only "OTHER") is about who is in it.
  if (withPicture && /safety|blocked|prohibited|\bOTHER\b|recogni[sz]able|real (people|person)|likeness|celebrit|public figure/i.test(raw)) return PICTURE_REFUSED;
  // Google won't draw or film real people (a name, a celebrity, a face): say so plainly.
  if (/recogni[sz]able (people|person|faces?)|(face|people|person) in (the|your) (picture|image|photo)/i.test(raw)) {
    return "Google can't make a video or picture from a photo of a real person's face. Use a photo of a product, food or place instead.";
  }
  if (/real (people|person)|likeness|celebrit|public figure|prominent people/i.test(raw)) {
    return "Google doesn't make videos or pictures of real people. Take out any person's name (a celebrity, yourself or someone you know) and describe the scene instead.";
  }
  // "Input blocked: <the provider's reason>" — the reason is written for people, so show it.
  const reason = /^(?:input|output|prompt|request) blocked:\s*(.{10,220})$/i.exec(raw.trim())?.[1];
  if (reason && !/https?:\/\//.test(reason)) return `The AI couldn't make this: ${reason}`;
  if (/safety|blocked|policy|filtered|responsible/i.test(raw)) return "That request was blocked by the AI's safety filters — try describing it differently.";
  if (/without a (picture|video)/i.test(raw)) return raw;
  // A retired or misspelt model name (e.g. an old Veo preview): the admin has to pick a current one.
  if (/not found|not supported|no longer available|does not exist|unknown model|model_not_found|deprecated/i.test(raw)) {
    return "This AI model isn't available any more. BrandGills needs to pick a current model (Admin → AI Usage → Settings).";
  }
  if (raw.length > 160 || /https?:\/\//.test(raw)) return "Couldn't generate this time. Please try again.";
  return `Couldn't generate: ${raw}`;
}

/** Refund — the user shouldn't pay for a generation that didn't happen. */
export async function refundAi(profileId: string, title: string, amount: number) {
  await createAdminClient().from("credit_transactions").insert({
    profile_id: profileId,
    type: "ai_refund",
    description: `Refund: ${title} generation failed`,
    amount,
    direction: "credit",
  });
}

/** Saves generated media to the public ai-media bucket (one retry); null when storage isn't set up. */
export async function storeMedia(profileId: string, bytes: ArrayBuffer | Buffer, contentType: string, ext: string): Promise<string | null> {
  const admin = createAdminClient();
  for (let attempt = 0; attempt < 2; attempt++) {
    const path = `${profileId}/${randomUUID()}.${ext}`;
    const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, bytes, { contentType, upsert: false });
    if (!error) return admin.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
  }
  return null;
}

/**
 * Keeps our own copy of a generated image: a data: URL is uploaded as is; a provider's
 * hosted link (which expires) is downloaded first. Null when it couldn't be saved.
 */
export async function storeImage(profileId: string, src: string): Promise<string | null> {
  const m = /^data:(image\/(png|jpeg|webp));base64,(.+)$/.exec(src);
  if (m) return storeMedia(profileId, Buffer.from(m[3], "base64"), m[1], m[2] === "jpeg" ? "jpg" : m[2]);
  if (!/^https:\/\//.test(src)) return null;
  try {
    const res = await fetch(src, { signal: AbortSignal.timeout(30_000) });
    const type = res.headers.get("content-type") ?? "image/png";
    if (!res.ok || !/^image\/(png|jpeg|webp)/.test(type)) return null;
    const ext = type.includes("jpeg") ? "jpg" : type.includes("webp") ? "webp" : "png";
    return storeMedia(profileId, await res.arrayBuffer(), type.split(";")[0], ext);
  } catch {
    return null;
  }
}

export type AiVideoStatus = { state: "running" } | { state: "done"; video: string } | { state: "failed"; error: string };

export interface AiJobRow {
  id: string;
  profile_id: string;
  tool: string;
  status: string;
  output: string | null;
  error: string | null;
  credits_used: number | null;
  created_at: string;
}
export const AI_JOB_COLS = "id, profile_id, tool, status, output, error, credits_used, created_at";

const titleOf = (tool: string) => AI_TOOLS.find((t) => tool.endsWith(`.${t.id}`))?.title ?? "AI";

/** Marks a pending use failed and refunds it. Only the call that flips it out of "pending" refunds. */
async function failJob(row: AiJobRow, message: string): Promise<AiVideoStatus> {
  // The provider's own words, for the server log (the user sees the friendly version).
  console.warn(`[ai] ${row.tool} failed: ${message.slice(0, 500)}`);
  const { data: flipped } = await createAdminClient()
    .from("ai_usage_logs")
    .update({ status: "failed", error: message.slice(0, 500), credits_used: 0 })
    .eq("id", row.id)
    .eq("status", "pending")
    .select("id");
  const charged = Number(row.credits_used) || 0;
  if (flipped?.length && charged > 0) await refundAi(row.profile_id, titleOf(row.tool), charged);
  return { state: "failed", error: `${friendlyError(message)}${charged > 0 ? " Your credits were refunded." : ""}` };
}

/**
 * Moves a video job on: still rendering, finished (download and keep our copy), or
 * failed (refund). Safe to call from several places at once. No revalidatePath here:
 * it also runs while a page renders.
 */
export async function settleVideoJob(row: AiJobRow): Promise<AiVideoStatus> {
  if (row.status === "success") return { state: "done", video: row.output ?? "" };
  // The log keeps the provider's own words; show the friendly version, as when it first failed.
  if (row.status === "failed") return { state: "failed", error: row.error ? friendlyError(row.error) : "The video couldn't be generated." };
  const tooOld = Date.now() - new Date(row.created_at).getTime() > VIDEO_GIVE_UP_MS;
  if (!row.output) return tooOld ? failJob(row, "The video didn't start.") : { state: "running" };

  try {
    const status = await checkVideo(row.output);
    if (status.state === "running") return tooOld ? failJob(row, "The video took too long.") : { state: "running" };
    if (status.state === "failed") return failJob(row, status.error);

    const url = await storeMedia(row.profile_id, "bytes" in status ? status.bytes : await downloadVideo(status.uri), "video/mp4", "mp4");
    if (!url) return failJob(row, setupPending("Couldn't save the video (AI media storage isn't set up — run migration 0038)."));
    const admin = createAdminClient();
    const { data: flipped } = await admin.from("ai_usage_logs").update({ status: "success", output: url }).eq("id", row.id).eq("status", "pending").select("id");
    if (!flipped?.length) {
      // Another check finished it first — use its copy.
      const { data: done } = await admin.from("ai_usage_logs").select("output").eq("id", row.id).maybeSingle();
      return { state: "done", video: (done?.output as string) ?? url };
    }
    return { state: "done", video: url };
  } catch (e) {
    // A network hiccup or a provider error while checking — keep waiting rather than failing the job.
    return tooOld ? failJob(row, e instanceof Error ? e.message : "The video failed.") : { state: "running" };
  }
}

const isVideoJob = (output: string | null) => !!output && /^(omni:|kling:|models\/)/.test(output);

/** This user's video jobs still rendering: finish the ones that are done (page load). */
export async function settleMyVideoJobs(profileId: string): Promise<number> {
  const { data } = await createAdminClient()
    .from("ai_usage_logs")
    .select(AI_JOB_COLS)
    .eq("profile_id", profileId)
    .eq("status", "pending")
    .not("output", "is", null)
    .order("created_at", { ascending: false })
    .limit(3);
  const jobs = ((data ?? []) as AiJobRow[]).filter((r) => isVideoJob(r.output));
  const results = await Promise.all(jobs.map((r) => settleVideoJob(r).catch(() => ({ state: "running" }) as AiVideoStatus)));
  return results.filter((r) => r.state !== "running").length;
}

/**
 * Daily cron: video jobs nobody came back for, and text / image uses that never
 * reported back. Finishes or fails them, so they stop holding a place in the
 * monthly allowance and failed ones are refunded.
 */
export async function settleStaleAiJobs(): Promise<{ checked: number; settled: number }> {
  const before = new Date(Date.now() - VIDEO_GIVE_UP_MS).toISOString();
  const { data, error } = await createAdminClient().from("ai_usage_logs").select(AI_JOB_COLS).eq("status", "pending").lt("created_at", before).order("created_at").limit(200);
  if (error) return { checked: 0, settled: 0 };
  let settled = 0;
  for (const row of (data ?? []) as AiJobRow[]) {
    if (isVideoJob(row.output)) {
      const r = await settleVideoJob(row).catch(() => ({ state: "running" }) as AiVideoStatus);
      if (r.state !== "running") settled++;
    } else if (Date.now() - new Date(row.created_at).getTime() > STUCK_USE_MS) {
      await failJob(row, "The generation didn't finish.");
      settled++;
    }
  }
  return { checked: data?.length ?? 0, settled };
}
