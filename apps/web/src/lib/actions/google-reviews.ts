"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { setupPending } from "@/lib/setup-pending";
import { DEMO_PREFIX, isDemo } from "@/lib/demo/guard";
import { demoDb, demoStore } from "@/lib/demo/store";
import { getCurrentProfile as demoProfile } from "@/lib/demo/captive-env";
import { getAudienceSizes as demoAudienceSizes } from "@/lib/demo/gr-data";
import { reviewUrlFrom } from "@/lib/review-link";
import { googleConfigured, putReply } from "@/lib/google-reviews/google";
import { syncBrand, writeReply, settingsFor } from "@/lib/google-reviews/engine";
import { getAudienceSizes } from "@/lib/google-reviews/data";
import { analyzeReview, cleanPoster, GR_BASE, RULE_ROWS, seoScore, templateReply, type GrRules, type GrSettings, type GrTone, type RuleMode } from "@/lib/google-reviews/types";

// Google Reviews: everything the brand changes from its review pages, plus the
// two calls the public review page makes.

export type GrResult = { ok: true; message?: string; id?: string } | { ok: false; error: string };

async function ctx() {
  // The local demo pages (/zz-captive, dev only) save into the demo store in server memory,
  // never into Supabase or Google. isDemo() is always false on the live site.
  if (await isDemo()) return { profile: await demoProfile(), supabase: demoDb() as unknown as Awaited<ReturnType<typeof createClient>>, brand: "Brew & Co", demo: true as const };
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Google Reviews is for brand accounts." as const };
  if ((await currentWorkspaceRole()) === "viewer") return { error: "Your role can view Google Reviews but not change them. Ask a workspace admin for editor access." as const };
  return { profile, supabase: await createClient(), brand: profile.business_name || profile.full_name || "our business", demo: false as const };
}
type Ctx = Exclude<Awaited<ReturnType<typeof ctx>>, { error: string }>;
const settingsOf = (c: Ctx) => (c.demo ? Promise.resolve(demoStore().gr.settings) : settingsFor(c.profile.id));
const refresh = () => {
  revalidatePath(GR_BASE, "layout");
  if (process.env.NODE_ENV !== "production") revalidatePath(DEMO_PREFIX, "layout");
};
const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const dbError = (e: { code?: string; message?: string } | null, fallback: string) =>
  e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? "")) ? setupPending("Google Reviews needs migration 0092_google_reviews.sql. Run it in Supabase, then try again.") : fallback;
const notConnected = () => (googleConfigured() ? "Connect your Google Business Profile first (Locations & QR)." : setupPending("Publishing on Google needs Google Business Profile API access. Add GOOGLE_BUSINESS_CLIENT_ID and GOOGLE_BUSINESS_CLIENT_SECRET once Google approves it."));

// ---------------------------------------------------------------------------
// Settings and rules
// ---------------------------------------------------------------------------

export async function grSaveSettings(input: Partial<GrSettings>): Promise<GrResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const cur = await settingsOf(c);
  const next = { ...cur, ...input };
  const row = {
    brand_id: c.profile.id,
    rules: next.rules,
    tone: (["warm", "pro", "short"] as GrTone[]).includes(next.tone) ? next.tone : "warm",
    keywords: Array.from(new Set((next.keywords ?? []).map((k) => str(k, 40)).filter(Boolean))).slice(0, 12),
    signature: str(next.signature, 60) || null,
    same_language: !!next.same_language,
    alert_inapp: !!next.alert_inapp,
    alert_email: !!next.alert_email,
    alert_whatsapp: !!next.alert_whatsapp,
    alert_max_stars: Math.min(3, Math.max(1, Math.round(Number(next.alert_max_stars) || 2))),
    alert_words: !!next.alert_words,
    updated_at: new Date().toISOString(),
  };
  const { error } = await c.supabase.from("gr_settings").upsert(row, { onConflict: "brand_id" });
  if (error) return { ok: false, error: dbError(error, "Couldn't save. Please try again.") };
  refresh();
  return { ok: true, message: "Saved" };
}

export async function grSetRule(key: keyof GrRules, mode: RuleMode): Promise<GrResult> {
  const row = RULE_ROWS.find((r) => r.key === key);
  if (!row || !row.modes.includes(mode)) return { ok: false, error: "That rule can't be set this way." };
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const cur = await settingsOf(c);
  return grSaveSettings({ rules: { ...cur.rules, [key]: mode } });
}

// ---------------------------------------------------------------------------
// Replies
// ---------------------------------------------------------------------------

async function reviewCtx(c: Ctx, reviewId: string) {
  const { data: r } = await c.supabase.from("gr_reviews").select("id, google_name, reviewer_name, rating, comment, location_id, gr_locations(title)").eq("id", reviewId).eq("brand_id", c.profile.id).maybeSingle();
  if (!r) return null;
  const s = await settingsOf(c);
  const loc = (r.gr_locations as unknown as { title: string } | null)?.title ?? "";
  return { r, s, rctx: { brand: c.brand, location: loc, keywords: s.keywords, signature: s.signature, brandId: c.profile.id } };
}

/** Three AI replies at once (warm, professional, short), each with its SEO score. */
export async function grWriteOptions(reviewId: string): Promise<{ ok: true; options: { tone: GrTone; text: string; seo: number }[] } | { ok: false; error: string }> {
  if (await isDemo()) {
    // Demo: replies from the built-in template (no AI call), so the reply flow can be tried.
    const d = demoStore().gr;
    const r = d.reviews.find((x) => x.id === String(reviewId));
    if (!r) return { ok: false, error: "Review not found." };
    const rc = { brand: "Brew & Co", location: (d.locations.find((l) => l.id === r.location_id)?.title ?? "").replace(/^Brew & Co · /, ""), keywords: d.settings.keywords, signature: d.settings.signature };
    const tones: GrTone[] = ["warm", "pro", "short"];
    return { ok: true, options: tones.map((t) => { const text = templateReply(r, t, rc); return { tone: t, text, seo: seoScore(text, rc.keywords) }; }) };
  }
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const x = await reviewCtx(c, reviewId);
  if (!x) return { ok: false, error: "Review not found." };
  const tones: GrTone[] = ["warm", "pro", "short"];
  const texts = await Promise.all(tones.map((t) => writeReply(x.r, t, x.rctx, x.s.same_language)));
  return { ok: true, options: tones.map((t, i) => ({ tone: t, text: texts[i], seo: seoScore(texts[i], x.s.keywords) })) };
}

export async function grSaveDraft(reviewId: string, text: string, tone?: GrTone): Promise<GrResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const draft = str(text, 4000) || null;
  const { error } = await c.supabase.from("gr_reviews").update({ draft, draft_tone: tone ?? null }).eq("id", reviewId).eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: dbError(error, "Couldn't save the draft.") };
  refresh();
  return { ok: true, message: draft ? "Draft saved: it's in the approval list" : "Draft cleared" };
}

async function publish(c: Ctx, reviewId: string, text: string, source: "manual" | "ai"): Promise<GrResult> {
  const reply = str(text, 4000);
  if (!reply) return { ok: false, error: "Write a reply first." };
  const { data: r } = await c.supabase.from("gr_reviews").select("google_name").eq("id", reviewId).eq("brand_id", c.profile.id).maybeSingle();
  if (!r) return { ok: false, error: "Review not found." };
  const { data: conn } = await c.supabase.from("gr_connections").select("status").eq("brand_id", c.profile.id).maybeSingle();
  if ((!c.demo && !googleConfigured()) || !conn || conn.status !== "connected") return { ok: false, error: c.demo ? "Connect your Google Business Profile first (Locations & QR)." : notConnected() };
  // The demo keeps the reply in its own store; it never calls Google.
  if (!c.demo) {
    try {
      await putReply(c.profile.id, r.google_name, reply);
    } catch (e) {
      return { ok: false, error: e instanceof Error ? `Google said: ${e.message}` : "Couldn't publish on Google." };
    }
  }
  await c.supabase.from("gr_reviews").update({ reply, replied_at: new Date().toISOString(), reply_source: source, draft: null, alert_seen: true }).eq("id", reviewId).eq("brand_id", c.profile.id);
  return { ok: true, message: "Reply published on Google" };
}

export async function grPublishReply(reviewId: string, text: string, fromAi = false): Promise<GrResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const r = await publish(c, reviewId, text, fromAi ? "ai" : "manual");
  if (r.ok) refresh();
  return r;
}

/** Publish AI drafts that were waiting for approval. */
export async function grApproveDrafts(reviewIds: string[]): Promise<GrResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const ids = (reviewIds ?? []).filter((x) => typeof x === "string").slice(0, 100);
  const { data } = await c.supabase.from("gr_reviews").select("id, draft").eq("brand_id", c.profile.id).in("id", ids).not("draft", "is", null);
  let done = 0;
  let lastError = "";
  for (const r of data ?? []) {
    const res = await publish(c, r.id, r.draft as string, "ai");
    if (res.ok) done++;
    else {
      lastError = res.error;
      break;
    }
  }
  refresh();
  if (!done) return { ok: false, error: lastError || "Nothing to approve." };
  return { ok: true, message: `${done} repl${done === 1 ? "y" : "ies"} published on Google` };
}

export async function grMarkAlertSeen(reviewId: string): Promise<GrResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const { error } = await c.supabase.from("gr_reviews").update({ alert_seen: true }).eq("id", reviewId).eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: dbError(error, "Couldn't update.") };
  refresh();
  return { ok: true, message: "Marked as seen" };
}

// ---------------------------------------------------------------------------
// Google connection
// ---------------------------------------------------------------------------

export async function grSync(): Promise<GrResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  if (c.demo) return demoSync();
  if (!googleConfigured()) return { ok: false, error: notConnected() };
  const { data: conn } = await c.supabase.from("gr_connections").select("status").eq("brand_id", c.profile.id).maybeSingle();
  if (!conn || conn.status === "disconnected") return { ok: false, error: notConnected() };
  const r = await syncBrand(c.profile.id, c.brand);
  refresh();
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, message: r.added ? `${r.added} new review${r.added === 1 ? "" : "s"}${r.autoReplied ? ` · AI replied to ${r.autoReplied}` : ""}${r.alerts ? ` · ${r.alerts} alert${r.alerts === 1 ? "" : "s"}` : ""}` : "Up to date" };
}

// Demo "sync": a new review arrives from the sample pool and the auto-reply rules run on it,
// the same way a real sync treats a new Google review.
const INCOMING: [number, string, string][] = [
  [5, "Amazing hazelnut latte and super quick service. Loved it!", "Nikita Rao"],
  [2, "Ordered a cold coffee, got it after 25 minutes. Staff seemed confused.", "Rahul Verma"],
  [4, "Good coffee and nice seating. Music was a bit loud.", "Pallavi S."],
  [5, "Best breakfast in Bandra, the eggs were perfect.", "Joel Pereira"],
  [3, "Coffee was nice but the table wasn't clean.", "Aisha K."],
  [1, "Very rude staff at billing. Won't come back.", "Anonymous"],
];
function demoSync(): GrResult {
  const d = demoStore().gr;
  const n = d.reviews.filter((r) => r.id.startsWith("rv-new")).length;
  const [rating, comment, name] = INCOMING[n % INCOMING.length];
  const s = d.settings;
  const mode = s.rules[rating >= 5 ? "five" : rating === 4 ? "four" : rating === 3 ? "three" : "low"];
  const loc = d.locations[n % d.locations.length];
  const rc = { brand: "Brew & Co", location: (loc?.title ?? "").replace(/^Brew & Co · /, ""), keywords: s.keywords, signature: s.signature };
  const text = templateReply({ reviewer_name: name, rating, comment }, s.tone, rc);
  const now = new Date().toISOString();
  const alert = rating <= s.alert_max_stars;
  d.reviews.unshift({
    id: `rv-new${n + 1}`,
    location_id: loc?.id ?? null,
    google_name: `demo/reviews/new${n + 1}`,
    reviewer_name: name,
    reviewer_photo: null,
    rating,
    comment,
    reviewed_at: now,
    reply: mode === "auto" ? text : null,
    replied_at: mode === "auto" ? now : null,
    reply_source: mode === "auto" ? "auto" : null,
    draft: mode === "approve" ? text : null,
    draft_tone: mode === "approve" ? s.tone : null,
    ...analyzeReview(rating, comment),
    alert_seen: !alert,
  } as (typeof d.reviews)[number]);
  d.connection = { ...d.connection, last_sync_at: now };
  if (loc) loc.total_reviews = (loc.total_reviews ?? 0) + 1;
  refresh();
  return { ok: true, message: `1 new review${mode === "auto" ? " · AI replied to 1" : ""}${alert ? " · 1 alert" : ""}` };
}

export async function grDisconnect(): Promise<GrResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  if (!c.demo) await createAdminClient().from("gr_tokens").delete().eq("brand_id", c.profile.id);
  const { error } = await c.supabase.from("gr_connections").update({ status: "disconnected" }).eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: dbError(error, "Couldn't disconnect.") };
  refresh();
  return { ok: true, message: "Google Business Profile disconnected. Your reviews stay here." };
}

// ---------------------------------------------------------------------------
// Locations, review link and poster
// ---------------------------------------------------------------------------

export async function grSaveLocation(input: { id?: string; title: string; address: string; link: string }): Promise<GrResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const title = str(input.title, 120);
  if (!title) return { ok: false, error: "Give the location a name." };
  const raw = str(input.link, 500);
  const review_url = raw ? reviewUrlFrom(raw) : null;
  if (raw && !review_url) return { ok: false, error: "Paste a Google review link (g.page/r/… or search.google.com/local/writereview…) or a Place ID." };
  const place_id = review_url ? (new URL(review_url).searchParams.get("placeid") ?? null) : null;
  const row = { title, address: str(input.address, 200) || null, review_url, place_id };
  if (input.id) {
    const { error } = await c.supabase.from("gr_locations").update(row).eq("id", input.id).eq("brand_id", c.profile.id);
    if (error) return { ok: false, error: dbError(error, "Couldn't save the location.") };
    refresh();
    return { ok: true, message: "Location saved", id: input.id };
  }
  const { data, error } = await c.supabase.from("gr_locations").insert({ brand_id: c.profile.id, ...row }).select("id").single();
  if (error) return { ok: false, error: dbError(error, "Couldn't add the location.") };
  refresh();
  return { ok: true, message: `${title} added. Print its review poster.`, id: data.id };
}

export async function grDeleteLocation(id: string): Promise<GrResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const { error } = await c.supabase.from("gr_locations").delete().eq("id", id).eq("brand_id", c.profile.id).is("google_name", null);
  if (error) return { ok: false, error: dbError(error, "Couldn't remove the location.") };
  refresh();
  return { ok: true, message: "Location removed" };
}

export async function grSavePoster(id: string, design: unknown): Promise<GrResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const poster = cleanPoster(design);
  if (!poster) return { ok: false, error: "Nothing to save." };
  const { error } = await c.supabase.from("gr_locations").update({ poster }).eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: dbError(error, "Couldn't save the poster.") };
  refresh();
  return { ok: true, message: "Poster design saved" };
}

// ---------------------------------------------------------------------------
// Ask for reviews
// ---------------------------------------------------------------------------

export async function grCreateRequest(input: { audience: "wifi" | "loyalty" | "recent"; location_id: string | null; send_when: "2h" | "next" | "now"; message: string }): Promise<GrResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  if (!["wifi", "loyalty", "recent"].includes(input.audience)) return { ok: false, error: "Choose who gets it." };
  const message = str(input.message, 1000);
  if (!message.includes("{link}")) return { ok: false, error: "Keep {link} in the message so customers can reach the review page." };
  const sizes = await (c.demo ? demoAudienceSizes : getAudienceSizes)(c.profile.id, Date.now());
  const recipients = sizes[input.audience];
  if (!recipients) return { ok: false, error: "Nobody is in this group yet." };
  const { error } = await c.supabase.from("gr_requests").insert({
    brand_id: c.profile.id,
    location_id: input.location_id || null,
    audience: input.audience,
    send_when: ["2h", "next", "now"].includes(input.send_when) ? input.send_when : "2h",
    message,
    recipients,
    status: "queued",
  });
  if (error) return { ok: false, error: dbError(error, "Couldn't save the request.") };
  refresh();
  return { ok: true, message: `Review request queued for ${recipients} customer${recipients === 1 ? "" : "s"}` };
}

// ---------------------------------------------------------------------------
// Public review page (no sign-in)
// ---------------------------------------------------------------------------

async function publicLocation(locationId: string) {
  if (await isDemo()) {
    const l = demoStore().gr.locations.find((x) => x.id === locationId);
    return l && l.active ? { id: l.id, brand_id: "demo", title: l.title, active: true, brand: "Brew & Co" } : null;
  }
  if (!/^[0-9a-f-]{36}$/i.test(locationId)) return null;
  const admin = createAdminClient();
  const { data } = await admin.from("gr_locations").select("id, brand_id, title, active").eq("id", locationId).maybeSingle();
  if (!data || !data.active) return null;
  const { data: p } = await admin.from("profiles").select("business_name, full_name").eq("id", data.brand_id).maybeSingle();
  return { ...data, brand: p?.business_name || p?.full_name || "us" };
}

/** A suggested review written from the stars and highlights the customer picked. */
export async function grSuggestReview(locationId: string, rating: number, highlights: string[]): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const loc = await publicLocation(locationId);
  if (!loc) return { ok: false, error: "This review page isn't available." };
  const stars = Math.min(5, Math.max(1, Math.round(rating)));
  const picks = (highlights ?? []).map((h) => str(h, 30)).filter(Boolean).slice(0, 6);
  const list = picks.length ? picks.map((p) => p.toLowerCase()).join(", ").replace(/, ([^,]*)$/, " and $1") : "the whole experience";
  const variants =
    stars >= 4
      ? [`Loved my visit to ${loc.brand} ${loc.title}! The ${list} ${picks.length > 1 ? "were" : "was"} excellent. I'll definitely be back.`, `Really nice experience at ${loc.brand} ${loc.title}. Special mention for the ${list}. Recommended!`]
      : [`Visited ${loc.brand} ${loc.title}. The ${list} could be better. Hope to see improvements on my next visit.`, `My visit to ${loc.brand} ${loc.title} was okay, but the ${list} wasn't great this time.`];
  return { ok: true, text: variants[Math.floor(Math.random() * variants.length)] };
}

export async function grSendFeedback(locationId: string, rating: number | null, message: string, contact: string): Promise<GrResult> {
  const loc = await publicLocation(locationId);
  if (!loc) return { ok: false, error: "This review page isn't available." };
  const text = str(message, 1000);
  if (!text) return { ok: false, error: "Write a short note." };
  if (await isDemo()) {
    demoStore().gr.feedback.unshift({ id: `fb-n${Date.now().toString(36)}`, location_id: loc.id, rating: rating ? Math.min(5, Math.max(1, Math.round(rating))) : null, message: text, contact: str(contact, 120) || null, created_at: new Date().toISOString() });
    refresh();
    return { ok: true, message: "Thank you! The team will read it." };
  }
  const { error } = await createAdminClient()
    .from("gr_feedback")
    .insert({ brand_id: loc.brand_id, location_id: loc.id, rating: rating ? Math.min(5, Math.max(1, Math.round(rating))) : null, message: text, contact: str(contact, 120) || null });
  if (error) return { ok: false, error: "Couldn't send. Please try again." };
  return { ok: true, message: "Thank you! The team will read it." };
}
