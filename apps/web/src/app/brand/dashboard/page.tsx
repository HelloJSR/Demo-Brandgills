import Link from "next/link";
import Image from "next/image";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getBrandDashboardData } from "./data";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { RingGauge } from "@/components/dashboard/RingGauge";
import { EmptyState } from "@/components/ui/EmptyState";
import { CountrySettingCard } from "@/components/account/CountrySettingCard";
import { Icon, type IconName } from "@/components/icons/Icon";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtRelativeTime, initialsOf } from "@/lib/format";

const ACTIVITY_ICON: Record<string, IconName> = {
  payment: "wallet",
  collaboration: "collab",
  campaign: "campaigns",
  message: "chat",
};

export default async function BrandDashboardPage() {
  const profile = await getCurrentProfile();
  const data = await getBrandDashboardData(profile.id);
  const firstName = (profile.business_name || profile.full_name || profile.username || "there").split(" ")[0];

  return (
    <div className="dashboard-rich dashboard-brand">
      <PageHeader
        title={`Welcome back, ${firstName}`}
        sub="Here's how your creator collaborations are progressing."
        actions={
          <>
            <Link href="/brand/campaigns/new" className="btn btn-gold">
              <Icon name="plus" size={15} /> Post Campaign Brief
            </Link>
            <Link href="/brand/collaborations/new" className="btn btn-secondary">
              <Icon name="plus" size={15} /> Invite a Creator
            </Link>
          </>
        }
      />

      <div className="card dash-profile-card mb-16">
        <div className="dash-profile-avatar-wrap">
          <div className="avatar sz-64 dash-profile-avatar" style={data.logoUrl ? { backgroundImage: `url('${data.logoUrl}')` } : undefined}>
            {!data.logoUrl && initialsOf(data.brandName)}
          </div>
          <span className="dash-profile-online-dot" title="Online" />
        </div>
        <div className="dash-profile-info">
          <div className="dash-profile-name-row">
            <span className="dash-profile-name">{data.brandName}</span>
          </div>
          <div className="dash-profile-meta">{[data.category, "Brand"].filter(Boolean).join(" · ")}</div>
          <div className="dash-profile-badges">
            <span className="badge badge-neutral">
              <Icon name="campaigns" size={11} /> {data.campaignMetrics.activeCount} Active Campaigns
            </span>
            <span className="badge badge-neutral">
              <Icon name="lock" size={11} /> {fmtCurrencyLocalized(data.campaignMetrics.escrowLocked, profile.country)} Escrow Locked
            </span>
            {!data.website && !data.tagline && (
              <Link href="/brand/profile" className="badge badge-gold">
                Complete your brand profile
              </Link>
            )}
          </div>
        </div>
        {data.tagline && <div className="dash-profile-quote">&ldquo;{data.tagline}&rdquo;</div>}
        <div className="dash-profile-completion">
          <div className="dash-profile-completion-top">
            <span>Profile Completion</span>
            <span>{Math.round(data.profileCompletionPct)}%</span>
          </div>
          <div className="progress">
            <div className="progress-bar" style={{ width: `${data.profileCompletionPct}%` }} />
          </div>
          {data.profileCompletionPct >= 100 && (
            <div className="dash-profile-complete-line">
              <Icon name="checkCircle" size={12} /> Great! Your brand profile is complete.
            </div>
          )}
        </div>
      </div>

      <div className="dash-quick-actions-row">
        <Link href="/brand/campaigns/new" className="dash-quick-tile tone-gold">
          <div className="dash-quick-tile-icon">
            <Icon name="campaigns" size={18} />
          </div>
          <div className="dash-quick-tile-text">
            <div className="dash-quick-tile-label">Post Campaign Brief</div>
            <div className="dash-quick-tile-sub">Open a new brief for creators</div>
          </div>
          <span className="dash-quick-tile-chevron">
            <Icon name="chevronRight" size={13} />
          </span>
        </Link>
        <Link href="/brand/discovery" className="dash-quick-tile tone-purple">
          <div className="dash-quick-tile-icon">
            <Icon name="discovery" size={18} />
          </div>
          <div className="dash-quick-tile-text">
            <div className="dash-quick-tile-label">Creator Discovery</div>
            <div className="dash-quick-tile-sub">Find creators that fit your brand</div>
          </div>
          <span className="dash-quick-tile-chevron">
            <Icon name="chevronRight" size={13} />
          </span>
        </Link>
        <Link href="/brand/ai-studio" className="dash-quick-tile tone-green">
          <div className="dash-quick-tile-icon">
            <Icon name="ai" size={18} />
          </div>
          <div className="dash-quick-tile-text">
            <div className="dash-quick-tile-label">AI Content Studio</div>
            <div className="dash-quick-tile-sub">Generate briefs, captions &amp; ideas</div>
          </div>
          <span className="dash-quick-tile-chevron">
            <Icon name="chevronRight" size={13} />
          </span>
        </Link>
        <Link href="/brand/wallet" className="dash-quick-tile tone-peach">
          <div className="dash-quick-tile-icon">
            <Icon name="wallet" size={18} />
          </div>
          <div className="dash-quick-tile-text">
            <div className="dash-quick-tile-label">Wallet &amp; Credits</div>
            <div className="dash-quick-tile-sub">Fund escrow and manage credits</div>
          </div>
          <span className="dash-quick-tile-chevron">
            <Icon name="chevronRight" size={13} />
          </span>
        </Link>
        <Link href="/brand/collaborations" className="dash-quick-tile tone-blue">
          <div className="dash-quick-tile-icon">
            <Icon name="collab" size={18} />
          </div>
          <div className="dash-quick-tile-text">
            <div className="dash-quick-tile-label">Collaborations</div>
            <div className="dash-quick-tile-sub">Track deals from invite to payout</div>
          </div>
          <span className="dash-quick-tile-chevron">
            <Icon name="chevronRight" size={13} />
          </span>
        </Link>
        <Link href="/brand/chat" className="dash-quick-tile tone-pink">
          <div className="dash-quick-tile-icon">
            <Icon name="chat" size={18} />
          </div>
          <div className="dash-quick-tile-text">
            <div className="dash-quick-tile-label">Chat &amp; Negotiation</div>
            <div className="dash-quick-tile-sub">Reply to creators and negotiate terms</div>
          </div>
          <span className="dash-quick-tile-chevron">
            <Icon name="chevronRight" size={13} />
          </span>
        </Link>
      </div>

      <div className="dash-locked-banner">
        <div className="dash-locked-icon">
          <Icon name="ai" size={20} />
        </div>
        <div className="dash-locked-body">
          <div className="dash-locked-title-row">
            <span className="dash-locked-title">AI Campaign Optimizer — Coming Soon</span>
            <span className="dash-locked-ai-badge">Powered by AI</span>
          </div>
          <div className="dash-locked-sub">Get budget recommendations, creator-fit scoring, and performance predictions for every brief.</div>
        </div>
        <div className="dash-locked-checklist">
          <span className="dash-locked-checklist-item">
            <Icon name="checkCircle" size={13} /> Budget Optimization
          </span>
          <span className="dash-locked-checklist-item">
            <Icon name="checkCircle" size={13} /> Creator Matching
          </span>
          <span className="dash-locked-checklist-item">
            <Icon name="checkCircle" size={13} /> Performance Predictions
          </span>
          <span className="dash-locked-checklist-item">
            <Icon name="checkCircle" size={13} /> Audience Insights
          </span>
        </div>
        <span className="btn btn-secondary btn-sm dash-locked-cta" style={{ pointerEvents: "none" }}>
          <Icon name="lock" size={13} /> Coming Soon
        </span>
      </div>

      <div className="grid grid-4 mb-16">
        <MetricCard label="Active Collaborations" value={data.active} icon="collab" note="Live overview" />
        <MetricCard label="Pending Invitations" value={data.pendingInvitations} icon="chat" note="Live overview" />
        <MetricCard
          label="Completed"
          value={data.completed}
          icon="checkCircle"
          note={data.successRatePct !== null ? `${Math.round(data.successRatePct)}% success rate` : "Live overview"}
        />
        <MetricCard label="Total Committed" value={fmtCurrencyLocalized(data.totalCommitted, profile.country)} icon="wallet" note="Live overview" />
      </div>

      <div className="grid grid-12 gap-16 mb-16">
        <div className="col-span-8">
          <div className="card">
            <div className="card-header">
              <h3>Active Collaborations</h3>
              <Link href="/brand/collaborations" className="card-link">
                View All <Icon name="chevronRight" size={12} />
              </Link>
            </div>
            {data.activeCollabCards.length === 0 ? (
              <EmptyState
                icon="collab"
                title="No active collaborations right now"
                desc="Invite a creator or post a campaign brief to get started."
                action={
                  <Link href="/brand/collaborations/new" className="btn btn-gold btn-sm">
                    Invite a Creator
                  </Link>
                }
                compact
              />
            ) : (
              data.activeCollabCards.map((c) => (
                <div className="dash-campaign-row" key={c.id}>
                  <div className="dash-campaign-row-main">
                    <div className="avatar sz-44">
                      {c.creatorAvatarUrl ? <Image src={c.creatorAvatarUrl} alt={c.creatorName} fill sizes="44px" /> : initialsOf(c.creatorName)}
                    </div>
                    <div className="dash-campaign-text">
                      <div className="dash-campaign-title">{c.campaignTitle}</div>
                      <div className="dash-campaign-brand">Creator: {c.creatorName}</div>
                      <div className="dash-campaign-meta">
                        <span className={`badge badge-${c.badgeTone}`}>{c.badgeLabel}</span>
                        <span className="dash-campaign-sub">{c.subText}</span>
                      </div>
                    </div>
                  </div>
                  <Link href={c.ctaHref} className={`btn btn-sm dash-campaign-cta ${c.badgeTone === "gold" ? "btn-gold" : "btn-secondary"}`}>
                    {c.ctaLabel}
                  </Link>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="col-span-4">
          <div className="card">
            <div className="card-header">
              <h3>Recent Activity</h3>
              <Link href="/brand/notifications" className="card-link">
                Mark as Read
              </Link>
            </div>
            {data.recentActivity.length === 0 ? (
              <EmptyState icon="notification" title="No recent activity" desc="Updates from your campaigns will show up here." compact />
            ) : (
              data.recentActivity.map((a) => (
                <div className="dash-activity-row" key={a.id}>
                  <div className="dash-activity-icon">
                    <Icon name={ACTIVITY_ICON[a.category] ?? "notification"} size={14} />
                  </div>
                  <div className="dash-activity-body">
                    <div className="dash-activity-title">{a.title}</div>
                    {a.sub && <div className="dash-activity-sub">{a.sub}</div>}
                    <div className="dash-activity-time">{fmtRelativeTime(a.createdAt).toUpperCase()}</div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="card mt-16">
            <div className="card-header">
              <h3>Upcoming Events</h3>
              <Link href="/brand/calendar" className="card-link">
                View Calendar
              </Link>
            </div>
            {data.upcomingEvents.length === 0 ? (
              <EmptyState icon="calendar" title="No upcoming events" desc="Meetings and deadlines will show up here." compact />
            ) : (
              data.upcomingEvents.map((m, i) => (
                <div className="dash-activity-row" key={i}>
                  <div className="dash-activity-icon">
                    <Icon name="calendar" size={14} />
                  </div>
                  <div className="dash-activity-body">
                    <div className="dash-activity-title">{m.title}</div>
                    <div className="dash-activity-sub">{m.type}</div>
                    <div className="dash-activity-time">{m.date.toUpperCase()}</div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="card mt-16">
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
            <Link href="/brand/wallet" className="btn btn-secondary btn-block">
              Manage Wallet
            </Link>
          </div>

          <div className="mt-16">
            <CountrySettingCard country={profile.country} />
          </div>
        </div>
      </div>

      <div className="card mb-16">
        <div className="card-header">
          <h3>Campaign Briefs</h3>
          <Link href="/brand/campaigns" className="card-link">
            View all
          </Link>
        </div>
        <div className="grid grid-3 mb-16">
          <MetricCard label="Active Campaigns" value={`${data.campaignMetrics.activeCount} Published`} icon="campaigns" />
          <MetricCard label="Escrow Vault Locked" value={fmtCurrencyLocalized(data.campaignMetrics.escrowLocked, profile.country)} icon="lock" />
          <MetricCard label="Creator Slots Allocated" value={data.campaignMetrics.slotsTotal} icon="users" />
        </div>
        {data.recentCampaigns.length === 0 ? (
          <EmptyState
            icon="campaigns"
            title="No campaign briefs yet"
            desc="Post a campaign brief to open it up to creator applications."
            action={
              <Link href="/brand/campaigns/new" className="btn btn-gold btn-sm">
                Post Campaign Brief
              </Link>
            }
            compact
          />
        ) : (
          data.recentCampaigns.map((c) => (
            <Link href="/brand/campaigns" className="collab-row" key={c.id}>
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

      <div className="card">
        <div className="card-header">
          <h3>Performance Snapshot</h3>
        </div>
        <div className="gauge-row" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
          <RingGauge pct={data.profileCompletionPct} color="var(--color-gold)" label="Brand Profile" sub="complete" />
          <RingGauge
            pct={data.applicationResponseRatePct ?? 0}
            color="var(--color-success)"
            label="Application Response"
            sub={data.applicationResponseRatePct !== null ? "of applications reviewed" : "No applications yet"}
          />
          <RingGauge
            pct={data.successRatePct ?? 0}
            color="#b15fe0"
            label="Collaboration Success"
            sub={data.successRatePct !== null ? "completed vs cancelled" : "No history yet"}
          />
        </div>
      </div>
    </div>
  );
}
