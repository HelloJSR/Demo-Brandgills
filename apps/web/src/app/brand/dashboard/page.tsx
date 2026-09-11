import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { StageBadge } from "@/components/collaboration/StageBadge";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { getBrandCampaigns, summarizeCampaigns } from "@/lib/campaign-data";
import { CountrySettingCard } from "@/components/account/CountrySettingCard";
import { Icon } from "@/components/icons/Icon";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate, initialsOf } from "@/lib/format";
import type { CollabStage } from "@brandgills/shared";

export default async function BrandDashboardPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const { data: collabs } = await supabase
    .from("collaborations")
    .select("id, creator_id, stage, amount, deadline, platform, created_at")
    .eq("brand_id", profile.id)
    .order("created_at", { ascending: false });

  const rows = collabs ?? [];
  const active = rows.filter((c) => !["completion", "rating", "declined", "cancelled"].includes(c.stage)).length;
  const pendingInvitations = rows.filter((c) => c.stage === "invitation").length;
  const completed = rows.filter((c) => c.stage === "completion" || c.stage === "rating").length;
  const totalCommitted = rows
    .filter((c) => !["declined", "cancelled"].includes(c.stage))
    .reduce((s, c) => s + Number(c.amount ?? 0), 0);

  const otherIds = Array.from(new Set(rows.slice(0, 6).map((r) => r.creator_id)));
  const creatorById = await getPublicProfilesByIds(otherIds);

  const campaigns = await getBrandCampaigns(profile.id);
  const campaignMetrics = summarizeCampaigns(campaigns);
  const recentCampaigns = campaigns.slice(0, 3);

  const firstName = (profile.business_name || profile.full_name || profile.username || "there").split(" ")[0];

  return (
    <div>
      <PageHeader
        title={`Welcome back, ${firstName}`}
        sub="Here's how your creator collaborations are progressing."
        actions={
          <>
            <Link prefetch={false} href="/brand/campaigns/new" className="btn btn-gold">
              <Icon name="plus" size={15} /> Post Campaign Brief
            </Link>
            <Link prefetch={false} href="/brand/collaborations/new" className="btn btn-secondary">
              <Icon name="plus" size={15} /> Invite a Creator
            </Link>
          </>
        }
      />

      <div className="grid grid-4 mb-16">
        <MetricCard label="Active Collaborations" value={active} icon="collab" />
        <MetricCard label="Pending Invitations" value={pendingInvitations} icon="chat" />
        <MetricCard label="Completed" value={completed} icon="checkCircle" />
        <MetricCard label="Total Committed" value={fmtCurrencyLocalized(totalCommitted, profile.country)} icon="wallet" />
      </div>

      <div className="card mb-16">
        <div className="card-header">
          <h3>Campaign Briefs</h3>
          <Link prefetch={false} href="/brand/campaigns" className="card-link">
            View all
          </Link>
        </div>
        <div className="grid grid-3 mb-16">
          <MetricCard label="Active Campaigns" value={`${campaignMetrics.activeCount} Published`} icon="campaigns" />
          <MetricCard label="Escrow Vault Locked" value={fmtCurrencyLocalized(campaignMetrics.escrowLocked, profile.country)} icon="lock" />
          <MetricCard label="Creator Slots Allocated" value={campaignMetrics.slotsTotal} icon="users" />
        </div>
        {recentCampaigns.length === 0 ? (
          <EmptyState
            icon="campaigns"
            title="No campaign briefs yet"
            desc="Post a campaign brief to open it up to creator applications."
            action={
              <Link prefetch={false} href="/brand/campaigns/new" className="btn btn-gold btn-sm">
                Post Campaign Brief
              </Link>
            }
            compact
          />
        ) : (
          recentCampaigns.map((c) => (
            <Link prefetch={false} href="/brand/campaigns" className="collab-row" key={c.id}>
              <div className="cr-party">
                <div className="avatar sz-36">
                  <Icon name="campaigns" size={16} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div className="fw-600">{c.title}</div>
                  <div className="cr-meta">
                    {c.category || "Uncategorized"} · {c.creator_slots} slots
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-16">
                <span className="cr-amount">{fmtCurrencyLocalized(c.budget, profile.country)}</span>
              </div>
            </Link>
          ))
        )}
      </div>

      <div className="grid grid-12 gap-16 mb-16">
        <div className="col-span-8">
          <div className="card">
            <div className="card-header">
              <h3>Recent Collaborations</h3>
              <Link prefetch={false} href="/brand/collaborations" className="card-link">
                View all
              </Link>
            </div>
            {rows.length === 0 ? (
              <EmptyState
                icon="collab"
                title="No collaborations yet"
                desc="Invite your first creator to get started."
                action={
                  <Link prefetch={false} href="/brand/collaborations/new" className="btn btn-gold btn-sm">
                    Invite a Creator
                  </Link>
                }
                compact
              />
            ) : (
              rows.slice(0, 6).map((c) => {
                const creator = creatorById.get(c.creator_id);
                const name = creator?.full_name || creator?.username || "Creator";
                return (
                  <Link prefetch={false} href={`/brand/collaborations/${c.id}`} className="collab-row" key={c.id}>
                    <div className="cr-party">
                      <div className="avatar sz-36">{initialsOf(name)}</div>
                      <div style={{ minWidth: 0 }}>
                        <div className="fw-600">{name}</div>
                        <div className="cr-meta">
                          {c.platform || "No platform"}
                          {c.deadline ? ` · Due ${fmtDate(c.deadline)}` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-16">
                      <span className="cr-amount">{fmtCurrencyLocalized(c.amount ?? 0, profile.country)}</span>
                      <StageBadge stage={c.stage as CollabStage} />
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </div>

        <div className="col-span-4">
          <div className="card mb-16">
            <div className="card-header">
              <h3>Wallet &amp; Credits</h3>
            </div>
            <div className="flex justify-between mb-8">
              <span className="text-sm text-muted">Wallet Balance</span>
              <span className="fw-600">{fmtCurrencyLocalized(profile.wallet_balance ?? 0, profile.country)}</span>
            </div>
            <div className="flex justify-between mb-12">
              <span className="text-sm text-muted">Available Credits</span>
              <span className="fw-600">{profile.credits ?? 0}</span>
            </div>
            <Link prefetch={false} href="/brand/wallet" className="btn btn-secondary btn-block">
              Manage Wallet
            </Link>
          </div>
          <CountrySettingCard country={profile.country} />
        </div>
      </div>
    </div>
  );
}
