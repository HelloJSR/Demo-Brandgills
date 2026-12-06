import { createAdminClient } from "@/lib/supabase/admin";
import { meetsFollowerRequirement, ratingSummary, totalFollowers, weightedEngagement } from "@/lib/creator-stats";
import { maskName } from "@/lib/access";
import { brandLockState } from "@/lib/creator-campaigns-data";
import type { CampaignBrief } from "@/lib/campaign-data";
import type { AgeBand } from "@brandgills/shared";
import { DEFAULT_FOLLOWER_TIER_LIST, followerTierLabels, type FollowerTier } from "@/lib/follower-tiers";
import { getFollowerTiers } from "@/lib/follower-tiers-server";

// Extra context for a creator looking at one campaign brief: does the
// creator actually fit it (from their real stats — no invented score), who
// the brand is and how it has treated creators before, and similar open
// collaborations. Everything here is derived from stored data.

export type FitState = "pass" | "fail" | "unknown";

export interface FitCheck {
  key: string;
  label: string;
  /** What the brand asked for. */
  required: string;
  /** What the creator has. */
  yours: string;
  state: FitState;
  /** Where to fix a "fail" / "unknown", if the creator can. */
  fixHref?: string;
}

export interface CampaignFit {
  checks: FitCheck[];
  /** 0-100 over the checks that could be evaluated; null when none could. */
  score: number | null;
  passCount: number;
  failCount: number;
}

export interface BrandTrust {
  logoUrl: string | null;
  tagline: string | null;
  description: string | null;
  website: string | null;
  socialLinks: { label: string; url: string }[];
  memberSince: string | null;
  rating: { avg: number; count: number };
  completedCollabs: number;
  activeCollabs: number;
  creatorsWorkedWith: number;
  /** Paid briefs lock the full budget in escrow when posted. */
  escrowFunded: boolean;
}

export interface SimilarCampaign {
  id: string;
  title: string;
  brandName: string;
  brandLocked: boolean;
  category: string | null;
  campaignType: string;
  payoutPerCreator: number | null;
  platforms: string[];
  deadline: string | null;
  coverUrl: string | null;
}

const fmtK = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K` : String(n));
const lower = (xs: string[]) => xs.map((x) => x.trim().toLowerCase()).filter(Boolean);
const OPEN_STATUSES = ["applications_open", "published"];
const COMPLETED = ["payment", "completion", "rating"];
const ACTIVE = ["negotiation", "agreement", "scheduling", "escrow_funded", "content_creation", "content_submission", "review", "revision", "approval"];

/** The creator data a fit check needs — load once, reuse for many campaigns. */
export interface FitProfile {
  accounts: { platform: string; handle: string | null; followers: number; engagement: number }[];
  profile: {
    categories: string[] | null;
    languages: string[] | null;
    location: string | null;
    gender_female_pct: number | null;
    age_bands: unknown;
    top_cities: string[] | null;
  } | null;
  /** Admin → Influencer Tiers, for the follower check. */
  tiers?: FollowerTier[];
}

export async function loadFitProfile(creatorId: string): Promise<FitProfile> {
  const admin = createAdminClient();
  const [{ data: accounts }, { data: cp }, tiers] = await Promise.all([
    admin.from("social_accounts").select("platform, handle, followers, engagement").eq("creator_id", creatorId),
    admin.from("creator_profiles").select("categories, languages, location, gender_female_pct, age_bands, top_cities").eq("profile_id", creatorId).maybeSingle(),
    getFollowerTiers(),
  ]);
  return {
    accounts: (accounts ?? []).map((a) => ({ ...a, followers: Number(a.followers) || 0, engagement: Number(a.engagement) || 0 })),
    profile: cp ?? null,
    tiers,
  };
}

export async function getCampaignFit(c: CampaignBrief, creatorId: string): Promise<CampaignFit> {
  return computeFit(c, await loadFitProfile(creatorId));
}

/** Pure: how a creator (FitProfile) measures up to one brief. */
export function computeFit(c: CampaignBrief, fp: FitProfile): CampaignFit {
  const acc = fp.accounts;
  const cp = fp.profile;
  const followers = totalFollowers(acc);
  const engagement = weightedEngagement(acc);
  const e = c.eligibility ?? {};
  const checks: FitCheck[] = [];

  // Followers — explicit min/max beat the tier preset.
  if (c.follower_tier || e.min_followers != null || e.max_followers != null) {
    const tiers = fp.tiers ?? DEFAULT_FOLLOWER_TIER_LIST;
    const tierLabel = c.follower_tier ? followerTierLabels(tiers)[c.follower_tier] : undefined;
    const range =
      e.min_followers != null || e.max_followers != null
        ? `${e.min_followers != null ? fmtK(e.min_followers) : "0"} – ${e.max_followers != null ? fmtK(e.max_followers) : "∞"}`
        : (tierLabel ?? "Any");
    checks.push({
      key: "followers",
      label: "Followers",
      required: range,
      yours: acc.length ? fmtK(followers) : "No accounts added",
      state: acc.length === 0 ? "unknown" : meetsFollowerRequirement(followers, c.follower_tier, e, tiers) ? "pass" : "fail",
      fixHref: acc.length === 0 ? "/creator/social" : undefined,
    });
  }

  // Platforms the brand wants content on.
  if (c.platforms.length > 0) {
    const mine = new Set(acc.map((a) => a.platform.toLowerCase()));
    const have = c.platforms.filter((p) => mine.has(p.toLowerCase()));
    checks.push({
      key: "platforms",
      label: "Platforms",
      required: c.platforms.join(", "),
      yours: have.length ? have.join(", ") : "None of these",
      state: have.length > 0 ? "pass" : acc.length === 0 ? "unknown" : "fail",
      fixHref: have.length === 0 ? "/creator/social" : undefined,
    });
  }

  if (e.min_engagement != null) {
    checks.push({
      key: "engagement",
      label: "Engagement rate",
      required: `${e.min_engagement}%+`,
      yours: acc.length ? `${engagement}%` : "—",
      state: acc.length === 0 ? "unknown" : engagement >= e.min_engagement ? "pass" : "fail",
    });
  }

  if (c.category) {
    const cats = lower(cp?.categories ?? []);
    checks.push({
      key: "category",
      label: "Niche",
      required: c.category,
      yours: cp?.categories?.length ? cp.categories.join(", ") : "Not set",
      state: cats.length === 0 ? "unknown" : cats.includes(c.category.toLowerCase()) ? "pass" : "fail",
      fixHref: cats.length === 0 ? "/creator/profile/edit" : undefined,
    });
  }

  if (e.languages?.length) {
    const mine = lower(cp?.languages ?? []);
    const hit = e.languages.filter((l) => mine.includes(l.toLowerCase()));
    checks.push({
      key: "languages",
      label: "Languages",
      required: e.languages.join(", "),
      yours: cp?.languages?.length ? cp.languages.join(", ") : "Not set",
      state: mine.length === 0 ? "unknown" : hit.length ? "pass" : "fail",
      fixHref: mine.length === 0 ? "/creator/profile/edit" : undefined,
    });
  }

  if (e.audience_min_female_pct != null) {
    const pct = cp?.gender_female_pct != null ? Number(cp.gender_female_pct) : null;
    checks.push({
      key: "gender",
      label: "Female audience",
      required: `${e.audience_min_female_pct}%+`,
      yours: pct != null ? `${pct}%` : "Not shared",
      state: pct == null ? "unknown" : pct >= e.audience_min_female_pct ? "pass" : "fail",
      fixHref: pct == null ? "/creator/profile/edit" : undefined,
    });
  }

  if (e.audience_age_bands?.length) {
    const bands = ((cp?.age_bands as AgeBand[] | null) ?? []).filter((b) => Number(b.v) >= 15).map((b) => b.k);
    const hit = e.audience_age_bands.filter((b) => bands.includes(b));
    checks.push({
      key: "age",
      label: "Audience age",
      required: e.audience_age_bands.join(", "),
      yours: bands.length ? bands.join(", ") : "Not shared",
      state: bands.length === 0 ? "unknown" : hit.length ? "pass" : "fail",
      fixHref: bands.length === 0 ? "/creator/profile/edit" : undefined,
    });
  }

  if (e.audience_locations?.length) {
    const mine = lower([...(cp?.top_cities ?? []), cp?.location ?? ""]);
    const hit = e.audience_locations.filter((l) => mine.some((m) => m.includes(l.toLowerCase()) || l.toLowerCase().includes(m)));
    checks.push({
      key: "locations",
      label: "Audience location",
      required: e.audience_locations.join(", "),
      yours: mine.length ? [...(cp?.top_cities ?? []), cp?.location].filter(Boolean).join(", ") : "Not shared",
      state: mine.length === 0 ? "unknown" : hit.length ? "pass" : "fail",
      fixHref: mine.length === 0 ? "/creator/profile/edit" : undefined,
    });
  }

  const judged = checks.filter((x) => x.state !== "unknown");
  const passCount = judged.filter((x) => x.state === "pass").length;
  return {
    checks,
    score: judged.length ? Math.round((passCount / judged.length) * 100) : null,
    passCount,
    failCount: judged.length - passCount,
  };
}

const SOCIAL_LABEL: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", youtube: "YouTube", linkedin: "LinkedIn", x: "X", twitter: "X", tiktok: "TikTok" };

export async function getBrandTrust(c: CampaignBrief, locked: boolean): Promise<BrandTrust> {
  const admin = createAdminClient();
  const [{ data: bp }, { data: prof }, { data: reviews }, { data: collabs }] = await Promise.all([
    admin.from("brand_profiles").select("tagline, description, website, social_links, logo_url").eq("profile_id", c.brand_id).maybeSingle(),
    admin.from("profiles").select("created_at").eq("id", c.brand_id).maybeSingle(),
    admin.from("reviews").select("rating").eq("reviewee_id", c.brand_id),
    admin.from("collaborations").select("creator_id, stage").eq("brand_id", c.brand_id),
  ]);
  const rows = collabs ?? [];
  const links = (bp?.social_links ?? {}) as Record<string, string>;
  // While the brand is locked, nothing that would identify it is sent.
  return {
    logoUrl: locked ? null : (bp?.logo_url ?? null),
    tagline: locked ? null : (bp?.tagline ?? null),
    description: locked ? null : (bp?.description ?? null),
    website: locked ? null : (bp?.website ?? null),
    socialLinks: locked
      ? []
      : Object.entries(links)
          .filter(([, url]) => typeof url === "string" && /^https?:\/\//.test(url))
          .map(([k, url]) => ({ label: SOCIAL_LABEL[k.toLowerCase()] ?? k, url })),
    memberSince: prof?.created_at ?? null,
    rating: ratingSummary((reviews ?? []).map((r) => ({ rating: Number(r.rating) }))),
    completedCollabs: rows.filter((r) => COMPLETED.includes(r.stage)).length,
    activeCollabs: rows.filter((r) => ACTIVE.includes(r.stage)).length,
    creatorsWorkedWith: new Set(rows.filter((r) => COMPLETED.includes(r.stage)).map((r) => r.creator_id)).size,
    escrowFunded: c.campaign_type === "paid" && Number(c.budget ?? 0) > 0,
  };
}

/** Up to 3 other open briefs in the same category (or on the same platforms). */
export async function getSimilarCampaigns(c: CampaignBrief, creatorId: string): Promise<SimilarCampaign[]> {
  const admin = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);
  let q = admin
    .from("campaigns")
    .select("id, brand_id, title, category, campaign_type, budget, creator_slots, platforms, application_deadline, cover_url")
    .neq("id", c.id)
    .eq("visibility", "public")
    .in("status", OPEN_STATUSES)
    .or(`application_deadline.is.null,application_deadline.gte.${today}`)
    .order("created_at", { ascending: false })
    .limit(12);
  if (c.category) q = q.eq("category", c.category);
  else if (c.platforms.length) q = q.overlaps("platforms", c.platforms);
  const [{ data: rows }, { data: mine }] = await Promise.all([q, admin.from("campaign_applications").select("campaign_id").eq("creator_id", creatorId)]);
  const applied = new Set((mine ?? []).map((a) => a.campaign_id));
  const list = (rows ?? []).filter((r) => !applied.has(r.id)).slice(0, 3);
  if (!list.length) return [];
  const [{ data: brands }, lockFor] = await Promise.all([
    admin.from("profiles").select("id, business_name, full_name").in("id", Array.from(new Set(list.map((r) => r.brand_id)))),
    brandLockState(creatorId, list as unknown as CampaignBrief[], new Set()),
  ]);
  const nameById = new Map((brands ?? []).map((b) => [b.id, b.business_name || b.full_name || "A brand"]));
  return list.map((r) => {
    const locked = lockFor(r as unknown as CampaignBrief).locked;
    const name = nameById.get(r.brand_id) ?? "A brand";
    return {
      id: r.id,
      title: r.title,
      brandName: locked ? maskName(name) : name,
      brandLocked: locked,
      category: r.category,
      campaignType: r.campaign_type,
      payoutPerCreator: r.budget ? Math.round(Number(r.budget) / Math.max(1, r.creator_slots)) : null,
      platforms: r.platforms ?? [],
      deadline: r.application_deadline,
      coverUrl: r.cover_url,
    };
  });
}
