import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreatorDashboardData } from "./data";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { RingGauge } from "@/components/dashboard/RingGauge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon, type IconName } from "@/components/icons/Icon";
import { fmtCurrency, fmtNumber, fmtRelativeTime, initialsOf } from "@/lib/format";

const ACTIVITY_ICON: Record<string, IconName> = {
  payment: "wallet",
  collaboration: "collab",
  campaign: "campaigns",
  message: "chat",
};

export default async function CreatorDashboardPage() {
  const profile = await getCurrentProfile();
  const data = await getCreatorDashboardData(profile.id);
  const firstName = (profile.full_name || profile.username || "there").split(" ")[0];
  const cp = data.creatorProfile;
  const name = profile.full_name || profile.username || "Creator";
  const categoryLine = [cp?.categories?.[0], cp?.location].filter(Boolean).join(" Creator · ") || "Creator";

  const earningsTrend =
    data.earningsLastMonth > 0
      ? {
          label: `${Math.abs(Math.round(((data.earningsThisMonth - data.earningsLastMonth) / data.earningsLastMonth) * 100))}% vs last month`,
          up: data.earningsThisMonth >= data.earningsLastMonth,
        }
      : undefined;

  return (
    <div className="dashboard-rich dashboard-creator">
      <PageHeader title={`Good Morning, ${firstName}`} sub="Here's what's happening with your brand deals today." />

      <div className="card dash-profile-card mb-16">
        <div className="avatar sz-64 dash-profile-avatar" style={cp?.avatar_url ? { backgroundImage: `url('${cp.avatar_url}')` } : undefined}>
          {!cp?.avatar_url && initialsOf(name)}
        </div>
        <div className="dash-profile-info">
          <div className="dash-profile-name">{name}</div>
          <div className="dash-profile-meta">{categoryLine}</div>
          <div className="dash-profile-badges">
            {data.totalFollowers > 0 && <span className="badge badge-neutral">{fmtNumber(data.totalFollowers)} Followers</span>}
            {data.avgEngagement > 0 && <span className="badge badge-neutral">{data.avgEngagement.toFixed(1)}% Engagement</span>}
            {data.totalFollowers === 0 && data.avgEngagement === 0 && (
              <Link prefetch={false} href="/creator/social" className="badge badge-gold">
                Connect your socials
              </Link>
            )}
          </div>
        </div>
        <div className="dash-profile-completion">
          <div className="dash-profile-completion-top">
            <span>Profile Completion</span>
            <span>{Math.round(data.profileCompletionPct)}%</span>
          </div>
          <div className="progress">
            <div className="progress-bar" style={{ width: `${data.profileCompletionPct}%` }} />
          </div>
        </div>
      </div>

      <div className="dash-quick-actions">
        <Link prefetch={false} href="/creator/campaigns" className="dash-quick-tile">
          <div className="dash-quick-tile-icon">
            <Icon name="campaigns" size={18} />
          </div>
          <span className="dash-quick-tile-label">Find Campaigns</span>
        </Link>
        <Link prefetch={false} href="/creator/ai-studio" className="dash-quick-tile">
          <div className="dash-quick-tile-icon">
            <Icon name="ai" size={18} />
          </div>
          <span className="dash-quick-tile-label">AI Content Studio</span>
        </Link>
        <Link prefetch={false} href="/creator/media-kit" className="dash-quick-tile">
          <div className="dash-quick-tile-icon">
            <Icon name="upload" size={18} />
          </div>
          <span className="dash-quick-tile-label">Upload Portfolio</span>
        </Link>
        <Link prefetch={false} href="/creator/wallet" className="dash-quick-tile">
          <div className="dash-quick-tile-icon">
            <Icon name="wallet" size={18} />
          </div>
          <span className="dash-quick-tile-label">Withdraw Money</span>
        </Link>
      </div>

      <div className="dash-locked-banner">
        <div className="dash-locked-icon">
          <Icon name="trendUp" size={20} />
        </div>
        <div className="dash-locked-body">
          <div className="dash-locked-title">AI Growth Coach — Coming Soon</div>
          <div className="dash-locked-sub">Audience retention analysis and content ideas, personalized to your niche. In development.</div>
        </div>
        <span className="btn btn-secondary btn-sm" style={{ pointerEvents: "none", opacity: 0.7 }}>
          <Icon name="lock" size={13} /> Coming Soon
        </span>
      </div>

      <div className="grid grid-4 mb-16">
        <MetricCard label="Total Earnings" value={fmtCurrency(data.earningsThisMonth)} icon="wallet" trend={earningsTrend} note={earningsTrend ? undefined : "This month"} />
        <MetricCard
          label="Active Campaigns"
          value={data.activeCollaborations}
          icon="collab"
          note={data.endingSoonCount > 0 ? `${data.endingSoonCount} ending this week` : "Live overview"}
        />
        <MetricCard
          label="Completed Campaigns"
          value={data.completedCount}
          icon="checkCircle"
          note={data.successRatePct !== null ? `${Math.round(data.successRatePct)}% success rate` : "Live overview"}
        />
        <MetricCard
          label="Average Rating"
          value={data.ratingCount > 0 ? data.avgRating.toFixed(1) : "—"}
          icon="star"
          note={data.ratingCount > 0 ? `Based on ${data.ratingCount} reviews` : "No reviews yet"}
        />
      </div>

      <div className="grid grid-12 gap-16">
        <div className="col-span-7">
          <div className="card">
            <div className="card-header">
              <h3>Active Campaigns</h3>
              <Link prefetch={false} href="/creator/collaborations" className="card-link">
                View All <Icon name="chevronRight" size={12} />
              </Link>
            </div>
            {data.activeCampaignCards.length === 0 ? (
              <EmptyState
                icon="collab"
                title="No active campaigns right now"
                desc="Browse open campaigns to start your next collaboration."
                action={
                  <Link prefetch={false} href="/creator/campaigns" className="btn btn-gold btn-sm">
                    Browse Campaigns
                  </Link>
                }
                compact
              />
            ) : (
              data.activeCampaignCards.map((c) => (
                <div className="dash-campaign-row" key={c.id}>
                  <div className="dash-campaign-row-main">
                    <div className="avatar sz-44">{initialsOf(c.brandName)}</div>
                    <div className="dash-campaign-text">
                      <div className="dash-campaign-title">{c.title}</div>
                      <div className="dash-campaign-brand">Brand: {c.brandName}</div>
                      <div className="dash-campaign-meta">
                        <span className={`badge badge-${c.badgeTone}`}>{c.badgeLabel}</span>
                        <span className="dash-campaign-sub">{c.subText}</span>
                      </div>
                    </div>
                  </div>
                  <Link prefetch={false}
                    href={c.ctaHref}
                    className={`btn btn-sm dash-campaign-cta ${c.ctaLabel === "Upload Deliverable" ? "btn-gold" : "btn-secondary"}`}
                  >
                    {c.ctaLabel}
                  </Link>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="col-span-5">
          <div className="card">
            <div className="card-header">
              <h3>Recent Activity</h3>
              <Link prefetch={false} href="/creator/notifications" className="card-link">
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
        </div>
      </div>

      <div className="grid grid-12 gap-16 mt-16">
        <div className="col-span-7">
          <div className="card performance-card">
            <div className="card-header performance-header">
              <div>
                <div className="performance-title">
                  <h3>Social Performance</h3>
                </div>
                <p>Connected channel snapshot</p>
              </div>
              <div className="performance-actions">
                <Link prefetch={false} href="/creator/social" className="card-link">
                  Manage accounts <Icon name="chevronRight" size={12} />
                </Link>
              </div>
            </div>
            {data.socialAccounts.length === 0 ? (
              <div style={{ padding: "16px 22px 22px" }}>
                <EmptyState
                  icon="social"
                  title="No social accounts connected"
                  desc="Connect Instagram, YouTube or other platforms so brands can see your reach."
                  action={
                    <Link prefetch={false} href="/creator/social" className="btn btn-gold btn-sm">
                      Connect an account
                    </Link>
                  }
                  compact
                />
              </div>
            ) : (
              <div className="dash-social-grid">
                {data.socialAccounts.map((s) => (
                  <div className="dash-social-tile" key={s.platform}>
                    <div className="dash-social-top">
                      <span className="dash-social-platform">{s.platform}</span>
                      {s.connected && <span className="dash-social-dot" />}
                    </div>
                    <div className="dash-social-followers">{fmtNumber(s.followers)}</div>
                    <div className="dash-social-sub">Followers</div>
                    <span className="dash-social-engagement">
                      <Icon name="trendUp" size={11} /> {s.engagement}% engagement
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="col-span-5">
          <div className="card">
            <div className="card-header">
              <h3>Performance Snapshot</h3>
            </div>
            <div className="gauge-row" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
              <RingGauge pct={data.profileCompletionPct} color="var(--color-gold)" label="Profile" sub="complete" />
              <RingGauge
                pct={data.ratingCount > 0 ? (data.avgRating / 5) * 100 : 0}
                color="var(--color-success)"
                label="Rating"
                sub={data.ratingCount > 0 ? `${data.ratingCount} reviews` : "No reviews"}
                displayText={data.ratingCount > 0 ? `${data.avgRating.toFixed(1)}★` : "—"}
              />
              <RingGauge pct={data.onTimeDeliveryPct} color="#b15fe0" label="On-time Delivery" sub="of deliverables" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
