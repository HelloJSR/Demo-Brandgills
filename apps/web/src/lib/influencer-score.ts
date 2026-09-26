import { createAdminClient } from "@/lib/supabase/admin";
import { ratingSummary, totalFollowers, weightedEngagement } from "@/lib/creator-stats";
import type { IconName } from "@/components/icons/Icon";

// BrandGills Influencer Score (0-100) and awards — computed from stored data
// only: reach, engagement, brand ratings, completed collaborations, on-time
// delivery, profile completeness and verification. Each part is capped, so
// no single number (e.g. a huge follower count) can carry the score alone.

export interface ScorePart {
  key: string;
  label: string;
  points: number;
  max: number;
  hint: string;
}

export interface Award {
  key: string;
  title: string;
  description: string;
  icon: IconName;
}

export interface InfluencerScore {
  score: number;
  tier: "Rising" | "Established" | "Pro" | "Elite";
  parts: ScorePart[];
  awards: Award[];
  /** The one part with the most room to grow, as a nudge. */
  nextStep: ScorePart | null;
}

const COMPLETED = ["payment", "completion", "rating"];

function tierFor(score: number): InfluencerScore["tier"] {
  if (score >= 85) return "Elite";
  if (score >= 65) return "Pro";
  if (score >= 40) return "Established";
  return "Rising";
}

export async function getInfluencerScore(creatorId: string): Promise<InfluencerScore> {
  const admin = createAdminClient();
  const [{ data: accounts }, { data: cp }, { data: reviews }, { data: collabs }, { count: portfolioCount }, { count: serviceCount }] = await Promise.all([
    admin.from("social_accounts").select("platform, handle, followers, engagement").eq("creator_id", creatorId),
    admin.from("creator_profiles").select("bio, avatar_url, categories, languages, location, verified, gender_female_pct, top_cities").eq("profile_id", creatorId).maybeSingle(),
    admin.from("reviews").select("rating").eq("reviewee_id", creatorId),
    admin.from("collaborations").select("id, stage").eq("creator_id", creatorId),
    admin.from("portfolio_items").select("id", { count: "exact", head: true }).eq("creator_id", creatorId),
    admin.from("creator_services").select("id", { count: "exact", head: true }).eq("creator_id", creatorId),
  ]);
  const acc = (accounts ?? []).map((a) => ({ ...a, followers: Number(a.followers) || 0, engagement: Number(a.engagement) || 0 }));
  const followers = totalFollowers(acc);
  const engagement = weightedEngagement(acc);
  const rating = ratingSummary((reviews ?? []).map((r) => ({ rating: Number(r.rating) })));
  const completedIds = (collabs ?? []).filter((c) => COMPLETED.includes(c.stage)).map((c) => c.id);
  const completed = completedIds.length;

  // On-time: approved deliverables finished by their due date.
  let onTime: { pct: number | null; total: number } = { pct: null, total: 0 };
  if (completedIds.length) {
    const { data: dels } = await admin
      .from("deliverables")
      .select("due_date, updated_at")
      .in("collaboration_id", completedIds)
      .eq("status", "approved")
      .not("due_date", "is", null);
    const rows = dels ?? [];
    if (rows.length) {
      const ok = rows.filter((d) => new Date(d.updated_at) <= new Date(`${d.due_date}T23:59:59`)).length;
      onTime = { pct: Math.round((ok / rows.length) * 100), total: rows.length };
    }
  }

  const profileChecks = [
    !!cp?.bio,
    !!cp?.avatar_url,
    (cp?.categories?.length ?? 0) > 0,
    (cp?.languages?.length ?? 0) > 0,
    !!cp?.location,
    cp?.gender_female_pct != null || (cp?.top_cities?.length ?? 0) > 0,
    (portfolioCount ?? 0) > 0,
    (serviceCount ?? 0) > 0,
  ];
  const completeness = profileChecks.filter(Boolean).length / profileChecks.length;

  // Reach on a log scale: 1K ≈ 5, 10K ≈ 10, 100K ≈ 15, 1M+ = 20.
  const reach = followers > 0 ? Math.min(20, Math.max(0, (Math.log10(followers) - 2) * 5)) : 0;
  // Engagement: 6%+ is full marks.
  const eng = Math.min(20, (engagement / 6) * 20);
  // Rating counts fully after 5 reviews; before that it's scaled down.
  const rate = rating.count ? (rating.avg / 5) * 15 * Math.min(1, rating.count / 5) : 0;
  const exp = Math.min(15, completed * 1.5);
  const time = onTime.pct != null ? (onTime.pct / 100) * 10 * Math.min(1, onTime.total / 3) : 0;
  const prof = completeness * 15;
  const ver = cp?.verified ? 5 : 0;

  const parts: ScorePart[] = [
    { key: "reach", label: "Reach", points: reach, max: 20, hint: "Connect every platform you post on." },
    { key: "engagement", label: "Engagement", points: eng, max: 20, hint: "Keep your engagement rate up — 6%+ earns full marks." },
    { key: "rating", label: "Brand ratings", points: rate, max: 15, hint: "Finish collaborations well — ratings count fully after 5 reviews." },
    { key: "experience", label: "Collaborations", points: exp, max: 15, hint: "Complete collaborations on BrandGills." },
    { key: "profile", label: "Profile", points: prof, max: 15, hint: "Add bio, photo, niche, languages, audience, portfolio and a rate card." },
    { key: "ontime", label: "On-time delivery", points: time, max: 10, hint: "Submit deliverables before their due date." },
    { key: "verified", label: "Verification", points: ver, max: 5, hint: "Get verified from your profile." },
  ].map((p) => ({ ...p, points: Math.round(p.points * 10) / 10 }));
  const score = Math.round(parts.reduce((s, p) => s + p.points, 0));

  const awards: Award[] = [];
  if (cp?.verified) awards.push({ key: "verified", title: "Verified Creator", description: "Identity checked by BrandGills.", icon: "shield" });
  if (completed >= 1) awards.push({ key: "first", title: "First Collab", description: "Completed a first paid collaboration.", icon: "rocket" });
  if (completed >= 10) awards.push({ key: "veteran", title: "Collab Veteran", description: "10+ collaborations completed.", icon: "collab" });
  if (rating.count >= 3 && rating.avg >= 4.5) awards.push({ key: "toprated", title: "Top Rated", description: `${rating.avg}★ from ${rating.count} brands.`, icon: "star" });
  if (onTime.total >= 5 && (onTime.pct ?? 0) >= 90) awards.push({ key: "reliable", title: "Always On Time", description: `${onTime.pct}% of deliverables on time.`, icon: "clock" });
  if (engagement >= 5 && followers >= 1000) awards.push({ key: "engaged", title: "Engagement Pro", description: `${engagement}% average engagement.`, icon: "trendUp" });
  if (followers >= 100_000) awards.push({ key: "100k", title: "100K Club", description: "100,000+ followers across platforms.", icon: "users" });
  if (completeness === 1) awards.push({ key: "complete", title: "Complete Profile", description: "Every section of the profile is filled in.", icon: "checkCircle" });

  const gaps = parts.filter((p) => p.max - p.points >= 2).sort((a, b) => b.max - b.points - (a.max - a.points));
  return { score, tier: tierFor(score), parts, awards, nextStep: gaps[0] ?? null };
}
