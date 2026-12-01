import "server-only";
import { createClient } from "@/lib/supabase/server";
import { cleanPoster, DEFAULT_GR_SETTINGS, DEFAULT_RULES, type GrConnection, type GrFeedback, type GrLocation, type GrRequest, type GrReview, type GrSettings } from "@/lib/google-reviews/types";

// Google Reviews: what the brand pages read (row level security keeps each
// brand to its own rows).

const missing = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? ""));

/** True until migration 0092 has been run. */
export async function grMissingMigration(): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.from("gr_locations").select("id").limit(1);
  return missing(error);
}

export async function getGrSettings(brandId: string): Promise<GrSettings> {
  const supabase = await createClient();
  const { data } = await supabase.from("gr_settings").select("*").eq("brand_id", brandId).maybeSingle();
  if (!data) return DEFAULT_GR_SETTINGS;
  return {
    rules: { ...DEFAULT_RULES, ...((data.rules as object) ?? {}) },
    tone: data.tone ?? "warm",
    keywords: data.keywords ?? [],
    signature: data.signature ?? null,
    same_language: data.same_language ?? true,
    alert_inapp: data.alert_inapp ?? true,
    alert_email: data.alert_email ?? true,
    alert_whatsapp: data.alert_whatsapp ?? false,
    alert_max_stars: data.alert_max_stars ?? 2,
    alert_words: data.alert_words ?? true,
  };
}

export async function getGrConnection(brandId: string): Promise<GrConnection | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("gr_connections").select("google_email, account_name, status, connected_at, last_sync_at, last_error").eq("brand_id", brandId).maybeSingle();
  return (data as GrConnection | null) ?? null;
}

export async function getGrLocations(brandId: string): Promise<GrLocation[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("gr_locations")
    .select("id, google_name, title, address, place_id, review_url, lat, lng, rating, total_reviews, poster, active, synced_at")
    .eq("brand_id", brandId)
    .order("created_at");
  return ((data ?? []) as GrLocation[]).map((l) => ({ ...l, rating: l.rating == null ? null : Number(l.rating), poster: cleanPoster(l.poster) }));
}

export async function getGrReviews(brandId: string, max = 3000): Promise<GrReview[]> {
  const supabase = await createClient();
  const out: GrReview[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data } = await supabase
      .from("gr_reviews")
      .select("id, location_id, google_name, reviewer_name, reviewer_photo, rating, comment, reviewed_at, reply, replied_at, reply_source, draft, draft_tone, sentiment, emotion, topics, alert_seen")
      .eq("brand_id", brandId)
      .order("reviewed_at", { ascending: false })
      .range(from, from + 999);
    out.push(...((data ?? []) as GrReview[]).map((r) => ({ ...r, topics: Array.isArray(r.topics) ? r.topics : [] })));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function getGrRequests(brandId: string): Promise<GrRequest[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("gr_requests").select("id, location_id, audience, send_when, message, recipients, status, created_at").eq("brand_id", brandId).order("created_at", { ascending: false }).limit(50);
  return (data ?? []) as GrRequest[];
}

export async function getGrFeedback(brandId: string): Promise<GrFeedback[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("gr_feedback").select("id, location_id, rating, message, contact, created_at").eq("brand_id", brandId).order("created_at", { ascending: false }).limit(50);
  return (data ?? []) as GrFeedback[];
}

/** How many customers each "Ask for reviews" audience reaches (WiFi guests and loyalty members who allowed messages). */
export async function getAudienceSizes(brandId: string, now: number): Promise<Record<"wifi" | "loyalty" | "recent", number>> {
  const supabase = await createClient();
  const day = (n: number) => new Date(now - n * 86400000).toISOString();
  const count = async (q: PromiseLike<{ count: number | null; error: unknown }>) => {
    const r = await q;
    return r.error ? 0 : (r.count ?? 0);
  };
  const [wifi, loyalty, recent] = await Promise.all([
    count(supabase.from("wifi_guests").select("id", { count: "exact", head: true }).eq("brand_id", brandId).eq("consent_offers", true).gte("last_seen", day(2))),
    count(supabase.from("loyalty_members").select("id", { count: "exact", head: true }).eq("brand_id", brandId).gte("last_visit_at", day(7))),
    count(supabase.from("wifi_guests").select("id", { count: "exact", head: true }).eq("brand_id", brandId).eq("consent_offers", true).gte("last_seen", day(30))),
  ]);
  return { wifi, loyalty, recent };
}

export function nowMs(): number {
  return Date.now();
}
