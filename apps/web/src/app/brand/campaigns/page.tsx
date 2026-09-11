import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getBrandCampaigns, summarizeCampaigns } from "@/lib/campaign-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { FOLLOWER_TIERS, EXECUTION_MODES } from "@brandgills/shared";

const FOLLOWER_LABEL = Object.fromEntries(FOLLOWER_TIERS.map((t) => [t.value, t.label]));
const EXECUTION_LABEL = Object.fromEntries(EXECUTION_MODES.map((m) => [m.value, m.label]));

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
          <Link prefetch={false} href="/brand/campaigns/new" className="btn btn-gold">
            <Icon name="plus" size={15} /> Create New Campaign
          </Link>
        }
      />

      <div className="grid grid-3 mb-16">
        <MetricCard label="Active Campaigns" value={`${metrics.activeCount} Published`} icon="campaigns" />
        <MetricCard label="Total Escrow Vault Balance" value={fmtCurrencyLocalized(metrics.escrowLocked, profile.country)} icon="lock" />
        <MetricCard label="Creator Slots Allocated" value={`${metrics.slotsTotal} Total Slots`} icon="users" />
      </div>

      {campaigns.length === 0 ? (
        <EmptyState
          icon="campaigns"
          title="No campaign briefs yet"
          desc="Post your first campaign brief to start receiving creator applications."
          action={
            <Link prefetch={false} href="/brand/campaigns/new" className="btn btn-gold btn-sm">
              Create New Campaign
            </Link>
          }
        />
      ) : (
        <div className="grid grid-2 gap-16">
          {campaigns.map((c) => {
            const payoutPerCreator = c.budget ? Math.round(Number(c.budget) / Math.max(1, c.creator_slots)) : null;
            return (
              <div className="campaign-brief-card" key={c.id}>
                {c.cover_url && <div className="cbc-cover" style={{ backgroundImage: `url('${c.cover_url}')` }} />}
                <div className="cbc-top">
                  <div className="cbc-badges">
                    {c.platforms.map((p) => (
                      <span className="badge-platform" key={p}>
                        {p}
                      </span>
                    ))}
                    {c.location && <span className="badge-location">📍 {c.location}</span>}
                  </div>
                  <div className="cbc-budget">
                    <b>{fmtCurrencyLocalized(c.budget, profile.country)}</b>
                    {c.campaign_type === "paid" && <span>Escrow Vault Locked</span>}
                  </div>
                </div>
                <div>
                  <div className="cbc-title">{c.title}</div>
                  {c.category && <div className="cbc-category">{c.category}</div>}
                </div>
                {c.description && <div className="cbc-desc">{c.description}</div>}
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
                    <b>{c.follower_tier ? FOLLOWER_LABEL[c.follower_tier] : "Any"}</b>
                  </div>
                  <div>
                    <span>Payout per Creator</span>
                    <b>{payoutPerCreator ? fmtCurrencyLocalized(payoutPerCreator, profile.country) : "—"}</b>
                  </div>
                </div>
                <div className="cbc-footer">
                  <span>{c.creator_slots} of {c.creator_slots} slots remaining</span>
                  <span className="text-muted">{c.status.replace(/_/g, " ")}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
