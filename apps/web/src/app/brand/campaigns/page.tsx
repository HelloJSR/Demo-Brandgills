import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getBrandCampaigns, summarizeCampaigns } from "@/lib/campaign-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { PlatformBadgesRow } from "@/components/campaigns/PlatformBadgesRow";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { truncateWords } from "@/lib/format";
import { FOLLOWER_TIERS, EXECUTION_MODES, CAMPAIGN_VISIBILITY_META } from "@brandgills/shared";

const FOLLOWER_LABEL = Object.fromEntries(FOLLOWER_TIERS.map((t) => [t.value, t.label]));
const EXECUTION_LABEL = Object.fromEntries(EXECUTION_MODES.map((m) => [m.value, m.label]));
const CARD_DESCRIPTION_MAX_WORDS = 22;

const STATUS_TONE: Record<string, string> = {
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

export default async function BrandCampaignsPage() {
  const profile = await getCurrentProfile();
  const campaigns = await getBrandCampaigns(profile.id);
  const metrics = summarizeCampaigns(campaigns);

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

      {campaigns.length === 0 ? (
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
            const hasEligibilityExtras =
              !!c.eligibility.languages?.length ||
              c.eligibility.min_engagement != null ||
              c.eligibility.audience_min_female_pct != null ||
              !!c.eligibility.audience_age_bands?.length ||
              !!c.eligibility.audience_locations?.length;

            return (
              <div className="campaign-brief-card cbc-compact" key={c.id}>
                <div
                  className={`cbc-cover${c.cover_url ? "" : " cbc-cover-empty"}`}
                  style={c.cover_url ? { backgroundImage: `url('${c.cover_url}')` } : undefined}
                />
                <div className="cbc-top">
                  <div className="cbc-badges">
                    <PlatformBadgesRow platforms={c.platforms} />
                    {c.visibility !== "public" && <span className="badge badge-neutral">{CAMPAIGN_VISIBILITY_META[c.visibility].label}</span>}
                  </div>
                  <div className="cbc-budget">
                    <b>{fmtCurrencyLocalized(c.budget, profile.country)}</b>
                    {c.campaign_type === "paid" && <span>Escrow Vault Locked</span>}
                  </div>
                </div>

                <div className="cbc-identity">
                  <div className="cbc-title">{c.title}</div>
                  <div className="cbc-category">
                    {c.category || "Uncategorized"}
                    {c.location && <> · 📍 {c.location}</>}
                  </div>
                </div>

                {c.description && <div className="cbc-desc">{truncateWords(c.description, CARD_DESCRIPTION_MAX_WORDS)}</div>}

                <div className="cbc-meta">
                  <div>
                    <span>Content Formats</span>
                    <b>{c.deliverables.length ? c.deliverables.join(", ") : "—"}</b>
                  </div>
                  <div>
                    <span>Execution Mode</span>
                    <b>{c.execution_mode ? EXECUTION_LABEL[c.execution_mode] ?? c.execution_mode : "—"}</b>
                  </div>
                  <div>
                    <span>Follower Requirement</span>
                    <b>
                      {c.eligibility.min_followers || c.eligibility.max_followers
                        ? `${c.eligibility.min_followers?.toLocaleString() ?? "0"} – ${c.eligibility.max_followers?.toLocaleString() ?? "∞"}`
                        : c.follower_tier
                          ? FOLLOWER_LABEL[c.follower_tier]
                          : "Any"}
                    </b>
                  </div>
                  <div>
                    <span>Payout per Creator</span>
                    <b>{payoutPerCreator ? fmtCurrencyLocalized(payoutPerCreator, profile.country) : "—"}</b>
                  </div>
                </div>

                {hasEligibilityExtras && (
                  <div className="cbc-eligibility">
                    <div className="cbc-eligibility-label">
                      <Icon name="filter" size={11} /> Eligibility Filters
                    </div>
                    <div className="cbc-eligibility-rows">
                      {!!c.eligibility.languages?.length && (
                        <div>
                          <span>Languages</span>
                          <b>{c.eligibility.languages.join(", ")}</b>
                        </div>
                      )}
                      {c.eligibility.min_engagement != null && (
                        <div>
                          <span>Min. Engagement</span>
                          <b>{c.eligibility.min_engagement}%</b>
                        </div>
                      )}
                      {(c.eligibility.audience_min_female_pct != null ||
                        !!c.eligibility.audience_age_bands?.length ||
                        !!c.eligibility.audience_locations?.length) && (
                        <div>
                          <span>Audience</span>
                          <b>
                            {[
                              c.eligibility.audience_min_female_pct != null ? `${c.eligibility.audience_min_female_pct}%+ female` : null,
                              c.eligibility.audience_age_bands?.length ? c.eligibility.audience_age_bands.join("/") : null,
                              c.eligibility.audience_locations?.length ? c.eligibility.audience_locations.join(", ") : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </b>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="cbc-footer">
                  <div className="cbc-footer-meta">
                    <span>
                      {c.creator_slots} of {c.creator_slots} slots remaining
                    </span>
                    <span className={`badge badge-${STATUS_TONE[c.status] ?? "neutral"}`}>{c.status.replace(/_/g, " ")}</span>
                  </div>
                  <Link href={`/brand/campaigns/${c.id}`} className="btn btn-secondary btn-sm">
                    View <Icon name="chevronRight" size={12} />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
