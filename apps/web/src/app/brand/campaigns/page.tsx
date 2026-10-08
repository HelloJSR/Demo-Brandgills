import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { getBrandCampaigns, summarizeCampaigns } from "@/lib/campaign-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { CollabCard, SavedHeart } from "@/components/campaigns/CollabCard";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { verifiedBrandIds } from "@/lib/verification";
import { CAMPAIGN_TYPE_META, CAMPAIGN_VISIBILITY_META } from "@brandgills/shared";
import { brandNeedsMembership } from "@/lib/brand-membership";
import { orgLabel } from "@/lib/portal";

// Status badge colour on the card cover.
const STATUS_TONE: Record<string, "muted" | "green" | "gold" | "red" | "blue"> = {
  draft: "muted",
  published: "blue",
  applications_open: "green",
  creator_selection: "gold",
  negotiation: "gold",
  agreement_pending: "gold",
  in_progress: "gold",
  content_review: "gold",
  completed: "green",
  cancelled: "red",
  archived: "muted",
};

export default async function BrandCampaignsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;
  const showArchived = view === "archived";
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const [allCampaigns, { data: brandProfile }] = await Promise.all([
    getBrandCampaigns(profile.id),
    supabase.from("brand_profiles").select("logo_url").eq("profile_id", profile.id).maybeSingle(),
  ]);
  const archivedCount = allCampaigns.filter((c) => c.archived_at).length;
  const campaigns = allCampaigns.filter((c) => (showArchived ? !!c.archived_at : !c.archived_at));
  const metrics = summarizeCampaigns(allCampaigns.filter((c) => !c.archived_at));
  const brandName = profile.business_name || profile.full_name || `Your ${orgLabel(profile)}`;
  const brandLogoUrl = brandProfile?.logo_url ?? null;
  const brandVerified = (await verifiedBrandIds([{ id: profile.id, country: profile.country }])).has(profile.id);

  const needsPlan = brandNeedsMembership(profile);

  return (
    <div>
      {needsPlan && (
        <div className="vg-banner vg-banner-info" style={{ marginBottom: 16 }}>
          <span className="vg-banner-icon">
            <Icon name="loyalty" size={22} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="vg-banner-top">
              <b>Choose a membership plan to start creating campaigns</b>
            </div>
            <p>Pick one of our plans and the campaign form opens right away.</p>
            <Link href="/brand/campaigns/new" className="btn btn-gold btn-sm mt-8">
              View membership plans <Icon name="arrowRight" size={14} />
            </Link>
          </div>
        </div>
      )}
      <PageHeader
        title="Create Campaign & Brief Desk"
        sub="Post campaign briefs with custom requirements, target platforms, follower tiers, delivery modes, and secured budgets."
        actions={
          <Link href="/brand/campaigns/new" className="btn btn-gold">
            <Icon name="plus" size={15} /> Create New Campaign
          </Link>
        }
      />

      <div className="grid grid-3 mb-16">
        <MetricCard label="Active Campaigns" value={`${metrics.activeCount} Published`} icon="campaigns" />
        <MetricCard label="Total Secured Funds Balance" value={fmtCurrencyLocalized(profile.wallet_balance ?? 0, profile.country)} icon="lock" />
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
        <div className="fx-grid">
          {campaigns.map((c) => {
            const payoutPerCreator = c.budget ? Math.round(Number(c.budget) / Math.max(1, c.creator_slots)) : null;
            return (
              <CollabCard
                key={c.id}
                href={`/brand/campaigns/${c.id}`}
                coverUrl={c.cover_url}
                brand={{ name: brandName, logoUrl: brandLogoUrl, verified: brandVerified }}
                chips={[c.category, CAMPAIGN_TYPE_META[c.campaign_type].label.replace(/ Campaign$/, "")]}
                title={c.title}
                description={c.description}
                money={payoutPerCreator ? fmtCurrencyLocalized(payoutPerCreator, profile.country) : null}
                deadline={c.application_deadline}
                tags={[...c.deliverables, ...c.platforms].map((label) => ({ label }))}
                coverStart={<span className={`cc-badge ${STATUS_TONE[c.status] ?? "muted"}`}>{c.status.replace(/_/g, " ").replace(/^./, (m) => m.toUpperCase())}</span>}
                coverEnd={c.visibility !== "public" ? <span className="cc-badge muted">{CAMPAIGN_VISIBILITY_META[c.visibility].label}</span> : null}
                aside={<SavedHeart id={c.id} label={c.title} />}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
