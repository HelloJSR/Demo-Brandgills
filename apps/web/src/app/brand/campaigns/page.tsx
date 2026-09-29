import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { getBrandCampaigns, summarizeCampaigns } from "@/lib/campaign-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { CampaignBriefCard, type CampaignBriefCardEligibility } from "@/components/campaigns/CampaignBriefCard";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { truncateWords, fmtDateRange } from "@/lib/format";
import { FOLLOWER_TIERS, CAMPAIGN_TYPE_META, CAMPAIGN_VISIBILITY_META } from "@brandgills/shared";

const FOLLOWER_LABEL = Object.fromEntries(FOLLOWER_TIERS.map((t) => [t.value, t.label]));
const CARD_DESCRIPTION_MAX_WORDS = 22;

const STATUS_TONE: Record<string, "muted" | "success" | "warning" | "gold" | "danger" | "info" | "neutral"> = {
  draft: "neutral",
  published: "info",
  applications_open: "success",
  creator_selection: "warning",
  negotiation: "warning",
  agreement_pending: "warning",
  in_progress: "warning",
  content_review: "warning",
  completed: "gold",
  cancelled: "danger",
  archived: "neutral",
};

export default async function BrandCampaignsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;
  const showArchived = view === "archived";
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const [allCampaigns, { data: brandProfile }] = await Promise.all([
    getBrandCampaigns(profile.id),
    supabase.from("brand_profiles").select("website, logo_url").eq("profile_id", profile.id).maybeSingle(),
  ]);
  const archivedCount = allCampaigns.filter((c) => c.archived_at).length;
  const campaigns = allCampaigns.filter((c) => (showArchived ? !!c.archived_at : !c.archived_at));
  const metrics = summarizeCampaigns(allCampaigns.filter((c) => !c.archived_at));
  const brandName = profile.business_name || profile.full_name || "Your Brand";
  const brandWebsite = brandProfile?.website ?? null;
  const brandLogoUrl = brandProfile?.logo_url ?? null;

  return (
    <div>
      <PageHeader
        title="Create Campaign & Brief Desk"
        sub="Post campaign briefs with custom requirements, target platforms, follower tiers, delivery modes, and locked escrow budgets."
        actions={
          <Link href="/brand/campaigns/new" className="btn btn-gold">
            <Icon name="plus" size={15} /> Create New Campaign
          </Link>
        }
      />

      <div className="grid grid-3 mb-16">
        <MetricCard label="Active Campaigns" value={`${metrics.activeCount} Published`} icon="campaigns" />
        <MetricCard label="Total Escrow Vault Balance" value={fmtCurrencyLocalized(profile.wallet_balance ?? 0, profile.country)} icon="lock" />
        <MetricCard label="Creator Slots Allocated" value={`${metrics.slotsTotal} Total Slots`} icon="users" />
      </div>

      {(archivedCount > 0 || showArchived) && (
        <div className="fx-tabs mb-16" role="tablist">
          <Link href="/brand/campaigns" role="tab" aria-selected={!showArchived} className={showArchived ? "" : "active"}>
            Campaigns <span>{allCampaigns.length - archivedCount}</span>
          </Link>
          <Link href="/brand/campaigns?view=archived" role="tab" aria-selected={showArchived} className={showArchived ? "active" : ""}>
            <Icon name="archive" size={13} /> Archived <span>{archivedCount}</span>
          </Link>
        </div>
      )}

      {showArchived && campaigns.length === 0 ? (
        <EmptyState icon="campaigns" title="Nothing archived" desc="Archive finished campaigns from their page to keep this list tidy." />
      ) : campaigns.length === 0 ? (
        <EmptyState
          icon="campaigns"
          title="No campaign briefs yet"
          desc="Post your first campaign brief to start receiving creator applications."
          action={
            <Link href="/brand/campaigns/new" className="btn btn-gold btn-sm">
              Create New Campaign
            </Link>
          }
        />
      ) : (
        <div className="card-grid-auto cbc-grid-5">
          {campaigns.map((c) => {
            const payoutPerCreator = c.budget ? Math.round(Number(c.budget) / Math.max(1, c.creator_slots)) : null;
            const eligibility: CampaignBriefCardEligibility = {
              languages: c.eligibility.languages?.length ? c.eligibility.languages.join(", ") : undefined,
              minEngagement: c.eligibility.min_engagement != null ? `${c.eligibility.min_engagement}%` : undefined,
              audience:
                [
                  c.eligibility.audience_min_female_pct != null ? `${c.eligibility.audience_min_female_pct}%+ female` : null,
                  c.eligibility.audience_age_bands?.length ? c.eligibility.audience_age_bands.join("/") : null,
                  c.eligibility.audience_locations?.length ? c.eligibility.audience_locations.join(", ") : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || undefined,
            };

            return (
              <CampaignBriefCard
                key={c.id}
                variant="compact"
                hideCover
                coverUrl={c.cover_url}
                brandName={brandName}
                brandWebsite={brandWebsite}
                brandLogoUrl={brandLogoUrl}
                typeLabel={CAMPAIGN_TYPE_META[c.campaign_type].label}
                visibilityLabel={c.visibility !== "public" ? CAMPAIGN_VISIBILITY_META[c.visibility].label : undefined}
                title={c.title}
                location={c.location}
                description={c.description ? truncateWords(c.description, CARD_DESCRIPTION_MAX_WORDS) : undefined}
                deliverablesLabel={c.deliverables.length ? c.deliverables.join(", ") : "—"}
                creatorRequirementLabel={
                  c.eligibility.min_followers || c.eligibility.max_followers
                    ? `${c.eligibility.min_followers?.toLocaleString() ?? "0"} – ${c.eligibility.max_followers?.toLocaleString() ?? "∞"}`
                    : c.follower_tier
                      ? FOLLOWER_LABEL[c.follower_tier]
                      : "Any"
                }
                payoutLabel={payoutPerCreator ? fmtCurrencyLocalized(payoutPerCreator, profile.country) : "—"}
                timelineLabel={c.start_date || c.application_deadline ? fmtDateRange(c.start_date, c.application_deadline) : "—"}
                platforms={c.platforms}
                eligibility={eligibility}
                slotsLabel={`${c.creator_slots} of ${c.creator_slots} slots remaining`}
                statusLabel={c.status.replace(/_/g, " ")}
                statusTone={STATUS_TONE[c.status] ?? "neutral"}
                cta={{ href: `/brand/campaigns/${c.id}`, label: "View Campaign" }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
