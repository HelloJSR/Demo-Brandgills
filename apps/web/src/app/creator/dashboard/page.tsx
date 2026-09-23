import Link from "next/link";
import Image from "next/image";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreatorDashboardData } from "./data";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { RingGauge } from "@/components/dashboard/RingGauge";
import { SocialPerformanceCard } from "@/components/dashboard/SocialPerformanceCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon, type IconName } from "@/components/icons/Icon";
import { fmtNumber, fmtRelativeTime, initialsOf } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { getEngagementSnapshots } from "@/lib/social-performance-data";

const ACTIVITY_ICON: Record<string, IconName> = {
  payment: "wallet",
  collaboration: "collab",
  campaign: "campaigns",
  message: "chat",
};

export default async function CreatorDashboardPage() {
  const profile = await getCurrentProfile();
  const [data, snapshots] = await Promise.all([getCreatorDashboardData(profile.id, profile.country), getEngagementSnapshots(profile.id)]);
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
        <div className="dash-profile-avatar-wrap">
          <div className="avatar sz-64 dash-profile-avatar" style={cp?.avatar_url ? { backgroundImage: `url('${cp.avatar_url}')` } : undefined}>
            {!cp?.avatar_url && initialsOf(name)}
          </div>
          <span className="dash-profile-online-dot" title="Online" />
        </div>
        <div className="dash-profile-info">
          <div className="dash-profile-name-row">
            <span className="dash-profile-name">{name}</span>
            {cp?.verified && <Icon name="checkCircle" size={15} className="dash-profile-verified" />}
          </div>
          <div className="dash-profile-meta">
            📍 {categoryLine}
          </div>
          <div className="dash-profile-badges">
            {data.totalFollowers > 0 && (
              <span className="badge badge-neutral">
                <Icon name="users" size={11} /> {fmtNumber(data.totalFollowers)} Followers
              </span>
            )}
            {data.avgEngagement > 0 && (
              <span className="badge badge-neutral">
                <Icon name="trendUp" size={11} /> {data.avgEngagement.toFixed(1)}% Engagement
              </span>
            )}
            {data.totalFollowers === 0 && data.avgEngagement === 0 && (
              <Link href="/creator/social" className="badge badge-gold">
                Connect your socials
              </Link>
            )}
          </div>
        </div>
        {cp?.trust_line && <div className="dash-profile-quote">&ldquo;{cp.trust_line}&rdquo;</div>}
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
              <Icon name="checkCircle" size={12} /> Great! Your profile is complete.
            </div>
          )}
        </div>
      </div>

      <div className="dash-quick-actions-row">
        <Link href="/creator/campaigns" className="dash-quick-tile tone-gold">
          <div className="dash-quick-tile-icon">
            <Icon name="discovery" size={18} />
          </div>
          <div className="dash-quick-tile-text">
            <div className="dash-quick-tile-label">Find Campaigns</div>
            <div className="dash-quick-tile-sub">Discover brand deals that match your style</div>
          </div>
          <span className="dash-quick-tile-chevron">
            <Icon name="chevronRight" size={13} />
          </span>
        </Link>
        <Link href="/creator/ai-studio" className="dash-quick-tile tone-purple">
          <div className="dash-quick-tile-icon">
            <Icon name="ai" size={18} />
          </div>
          <div className="dash-quick-tile-text">
            <div className="dash-quick-tile-label">AI Content Studio</div>
            <div className="dash-quick-tile-sub">Generate captions, ideas, scripts &amp; more</div>
          </div>
          <span className="dash-quick-tile-chevron">
            <Icon name="chevronRight" size={13} />
          </span>
        </Link>
        <Link href="/creator/media-kit" className="dash-quick-tile tone-green">
          <div className="dash-quick-tile-icon">
            <Icon name="upload" size={18} />
          </div>
          <div className="dash-quick-tile-text">
            <div className="dash-quick-tile-label">Upload Portfolio</div>
            <div className="dash-quick-tile-sub">Showcase your best work to get noticed</div>
          </div>
          <span className="dash-quick-tile-chevron">
            <Icon name="chevronRight" size={13} />
          </span>
        </Link>
        <Link href="/creator/wallet" className="dash-quick-tile tone-peach">
          <div className="dash-quick-tile-icon">
            <Icon name="wallet" size={18} />
          </div>
          <div className="dash-quick-tile-text">
            <div className="dash-quick-tile-label">Withdraw Money</div>
            <div className="dash-quick-tile-sub">Access your earnings quickly and securely</div>
          </div>
          <span className="dash-quick-tile-chevron">
            <Icon name="chevronRight" size={13} />
          </span>
        </Link>
        <Link href="/creator/collaborations" className="dash-quick-tile tone-blue">
          <div className="dash-quick-tile-icon">
            <Icon name="collab" size={18} />
          </div>
          <div className="dash-quick-tile-text">
            <div className="dash-quick-tile-label">Collaborations</div>
            <div className="dash-quick-tile-sub">Track deals from invite to completion</div>
          </div>
          <span className="dash-quick-tile-chevron">
            <Icon name="chevronRight" size={13} />
          </span>
        </Link>
        <Link href="/creator/chat" className="dash-quick-tile tone-pink">
          <div className="dash-quick-tile-icon">
            <Icon name="chat" size={18} />
          </div>
          <div className="dash-quick-tile-text">
            <div className="dash-quick-tile-label">Chat &amp; Negotiation</div>
            <div className="dash-quick-tile-sub">Reply to brands and manage offers</div>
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
            <span className="dash-locked-title">AI Growth Coach — Coming Soon</span>
            <span className="dash-locked-ai-badge">Powered by AI</span>
          </div>
          <div className="dash-locked-sub">Get audience insights, content ideas, and personalized growth tips for your niche.</div>
        </div>
        <div className="dash-locked-checklist">
          <span className="dash-locked-checklist-item">
            <Icon name="checkCircle" size={13} /> Audience Analysis
          </span>
          <span className="dash-locked-checklist-item">
            <Icon name="checkCircle" size={13} /> Growth Strategy
          </span>
          <span className="dash-locked-checklist-item">
            <Icon name="checkCircle" size={13} /> Content Suggestions
          </span>
          <span className="dash-locked-checklist-item">
            <Icon name="checkCircle" size={13} /> Personalized Insights
          </span>
        </div>
        <span className="btn btn-secondary btn-sm dash-locked-cta" style={{ pointerEvents: "none" }}>
          <Icon name="lock" size={13} /> Coming Soon
        </span>
      </div>

      <div className="grid grid-4 mb-16">
        <MetricCard label="Total Earnings" value={fmtCurrencyLocalized(data.earningsThisMonth, profile.country)} icon="wallet" trend={earningsTrend} note={earningsTrend ? undefined : "This month"} />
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
              <Link href="/creator/collaborations" className="card-link">
                View All <Icon name="chevronRight" size={12} />
              </Link>
            </div>
            {data.activeCampaignCards.length === 0 ? (
              <EmptyState
                icon="collab"
                title="No active campaigns right now"
                desc="Browse open campaigns to start your next collaboration."
                action={
                  <Link href="/creator/campaigns" className="btn btn-gold btn-sm">
                    Browse Campaigns
                  </Link>
                }
                compact
              />
            ) : (
              data.activeCampaignCards.map((c) => (
                <div className="dash-campaign-row" key={c.id}>
                  <div className="dash-campaign-row-main">
                    <div className="avatar sz-44">
                      {c.brandAvatarUrl ? <Image src={c.brandAvatarUrl} alt={c.brandName} fill sizes="44px" /> : initialsOf(c.brandName)}
                    </div>
                    <div className="dash-campaign-text">
                      <div className="dash-campaign-title">{c.title}</div>
                      <div className="dash-campaign-brand">Brand: {c.brandName}</div>
                      <div className="dash-campaign-meta">
                        <span className={`badge badge-${c.badgeTone}`}>{c.badgeLabel}</span>
                        <span className="dash-campaign-sub">{c.subText}</span>
                      </div>
                    </div>
                  </div>
                  <Link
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
              <Link href="/creator/notifications" className="card-link">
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
              <Link href="/creator/calendar" className="card-link">
                View Calendar
              </Link>
            </div>
            {data.upcomingMeetings.length === 0 ? (
              <EmptyState icon="calendar" title="No upcoming events" desc="Meetings and deadlines will show up here." compact />
            ) : (
              data.upcomingMeetings.map((m, i) => (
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
        </div>
      </div>

      {data.socialAccounts.length === 0 ? (
        <div className="card mt-16">
          <div className="card-header">
            <h3>Social Performance</h3>
          </div>
          <EmptyState
            icon="social"
            title="No social accounts connected"
            desc="Connect Instagram, YouTube or other platforms so brands can see your reach."
            action={
              <Link href="/creator/social" className="btn btn-gold btn-sm">
                Connect an account
              </Link>
            }
            compact
          />
        </div>
      ) : (
        <div className="mt-16">
          <SocialPerformanceCard snapshots={snapshots} accounts={data.socialAccounts} />
        </div>
      )}

      <div className="card mt-16">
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
  );
}
