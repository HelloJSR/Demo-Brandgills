import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { aiAvailability, generateText } from "@/lib/ai";
import { logFreeAiUse } from "@/lib/ai-log";
import { notifyProfile } from "@/lib/notify";
import { listLocations, listReviews, putReply, starsOf } from "@/lib/google-reviews/google";
import { analyzeReview, DEFAULT_GR_SETTINGS, DEFAULT_RULES, GR_BASE, isAlert, ruleFor, templateReply, type GrSettings, type GrTone, type ReplyCtx } from "@/lib/google-reviews/types";

// Google Reviews engine: AI replies, syncing reviews from Google, and the
// auto-reply rules and alerts that run on every new review.

const TONE_TEXT: Record<GrTone, string> = {
  warm: "warm, friendly and personal",
  pro: "professional and polite",
  short: "short (one or two sentences) and friendly",
};

/** A reply in the given tone: from the AI provider when it is on, else a template written from the review. */
export async function writeReply(review: { reviewer_name: string | null; rating: number; comment: string | null }, tone: GrTone, ctx: ReplyCtx, sameLanguage = true): Promise<string> {
  try {
    const settings = await getPlatformSettings();
    if (!aiAvailability(settings, "text").ok) return templateReply(review, tone, ctx);
    const system = `You write replies from a business to its Google reviews. Reply as ${ctx.brand} (${ctx.location}). Be ${TONE_TEXT[tone]}. Thank the reviewer by first name, mention one specific thing from their review, and for unhappy reviews apologise sincerely and invite them back without making excuses or offering anything in return for changing the review. Work these keywords in naturally only if they fit: ${ctx.keywords.join(", ") || "none"}. ${sameLanguage ? "Reply in the same language as the review." : "Reply in English."} No hashtags, no emojis, under 90 words. End with " – ${ctx.signature || `Team ${ctx.brand}`}". Return only the reply.`;
    const prompt = `Reviewer: ${review.reviewer_name || "a customer"}\nStars: ${review.rating}/5\nReview: ${review.comment || "(no text, rating only)"}`;
    const r = await generateText(settings, system, prompt);
    // Free for the brand, but logged so Admin → AI Usage shows the cost.
    if (ctx.brandId) await logFreeAiUse(createAdminClient(), { profileId: ctx.brandId, tool: "review_reply.brand", provider: settings.ai.provider, model: r.model, tokens: r.tokens, ok: !!r.text.trim() });
    return r.text.trim() || templateReply(review, tone, ctx);
  } catch {
    return templateReply(review, tone, ctx);
  }
}

export async function settingsFor(brandId: string): Promise<GrSettings> {
  const admin = createAdminClient();
  const { data } = await admin.from("gr_settings").select("*").eq("brand_id", brandId).maybeSingle();
  if (!data) return DEFAULT_GR_SETTINGS;
  return { ...DEFAULT_GR_SETTINGS, ...data, rules: { ...DEFAULT_RULES, ...((data.rules as object) ?? {}) }, keywords: data.keywords ?? [] } as GrSettings;
}

/**
 * Brings in the brand's locations and reviews from Google. New reviews are
 * analysed, the auto-reply rules run, and negative ones send an alert.
 */
export async function syncBrand(brandId: string, brandName: string): Promise<{ ok: true; added: number; autoReplied: number; alerts: number } | { ok: false; error: string }> {
  const admin = createAdminClient();
  try {
    const s = await settingsFor(brandId);
    const { accountName, locations } = await listLocations(brandId);
    let added = 0,
      autoReplied = 0,
      alerts = 0;
    for (const gl of locations) {
      const { data: loc } = await admin
        .from("gr_locations")
        .upsert(
          { brand_id: brandId, google_name: gl.name, title: gl.title, address: gl.address, place_id: gl.placeId, review_url: gl.reviewUrl, lat: gl.lat, lng: gl.lng, synced_at: new Date().toISOString() },
          { onConflict: "brand_id,google_name" },
        )
        .select("id, title, active")
        .single();
      if (!loc || !loc.active) continue;
      const { reviews, average, total } = await listReviews(brandId, gl.name);
      await admin.from("gr_locations").update({ rating: average, total_reviews: total }).eq("id", loc.id);
      const { data: known } = await admin.from("gr_reviews").select("google_name, reply").eq("brand_id", brandId).eq("location_id", loc.id);
      const knownMap = new Map((known ?? []).map((k) => [k.google_name as string, k.reply as string | null]));
      const ctx: ReplyCtx = { brand: brandName, location: loc.title, keywords: s.keywords, signature: s.signature, brandId };
      for (const g of reviews) {
        const rating = starsOf(g.starRating);
        const comment = g.comment ?? null;
        if (knownMap.has(g.name)) {
          // A reply written on Google directly shows up here too.
          if (g.reviewReply && !knownMap.get(g.name))
            await admin.from("gr_reviews").update({ reply: g.reviewReply.comment, replied_at: g.reviewReply.updateTime, reply_source: "google", draft: null }).eq("brand_id", brandId).eq("google_name", g.name);
          continue;
        }
        const a = analyzeReview(rating, comment);
        const row: Record<string, unknown> = {
          brand_id: brandId,
          location_id: loc.id,
          google_name: g.name,
          reviewer_name: g.reviewer?.displayName ?? null,
          reviewer_photo: g.reviewer?.profilePhotoUrl ?? null,
          rating,
          comment,
          reviewed_at: g.createTime,
          sentiment: a.sentiment,
          emotion: a.emotion,
          topics: a.topics,
          ...(g.reviewReply ? { reply: g.reviewReply.comment, replied_at: g.reviewReply.updateTime, reply_source: "google" } : {}),
        };
        if (!g.reviewReply) {
          const mode = ruleFor({ rating, sentiment: a.sentiment }, s.rules);
          if (mode === "auto" || mode === "approve") {
            const text = await writeReply({ reviewer_name: g.reviewer?.displayName ?? null, rating, comment }, s.tone, ctx, s.same_language);
            if (mode === "auto") {
              try {
                await putReply(brandId, g.name, text);
                Object.assign(row, { reply: text, replied_at: new Date().toISOString(), reply_source: "auto" });
                autoReplied++;
              } catch {
                row.draft = text;
              }
            } else row.draft = text;
            row.draft_tone = s.tone;
          }
        }
        await admin.from("gr_reviews").insert(row);
        added++;
        if (isAlert({ rating, sentiment: a.sentiment }, s) && !g.reviewReply) {
          alerts++;
          if (s.alert_inapp || s.alert_email)
            await notifyProfile(brandId, {
              // "account" always e-mails; "message" stays in the app unless the brand turned e-mail on for it.
              category: s.alert_email ? "account" : "message",
              title: `New ${rating}★ review at ${loc.title}`,
              sub: `${g.reviewer?.displayName ?? "A customer"}: "${(comment ?? "").slice(0, 90)}"`,
              link: `${GR_BASE}/reviews`,
              emailSubject: `Negative Google review at ${loc.title}`,
              ctaLabel: "Reply now",
            });
        }
      }
    }
    await admin.from("gr_connections").update({ last_sync_at: new Date().toISOString(), last_error: null, status: "connected", ...(accountName ? { account_name: accountName } : {}) }).eq("brand_id", brandId);
    return { ok: true, added, autoReplied, alerts };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Sync failed";
    await admin.from("gr_connections").update({ last_error: msg }).eq("brand_id", brandId);
    return { ok: false, error: msg };
  }
}
