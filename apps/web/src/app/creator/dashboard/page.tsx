import Link from "next/link";
import Image from "next/image";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreatorDashboardData } from "./data";
import { RingGauge } from "@/components/dashboard/RingGauge";
import { SocialPerformanceCard } from "@/components/dashboard/SocialPerformanceCard";
import { InfluencerScoreCard } from "@/components/creator/InfluencerScoreCard";
import { getInfluencerScore } from "@/lib/influencer-score";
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

const QUICK: { href: string; label: string; sub: string; icon: IconName }[] = [
  { href: "/creator/campaigns", label: "Find collaborations", sub: "Brand deals for you", icon: "discovery" },
  { href: "/creator/ai-studio", label: "AI studio", sub: "Captions & ideas", icon: "ai" },
  { href: "/creator/media-kit", label: "Media kit", sub: "Share your reach", icon: "mediakit" },
  { href: "/creator/collaborations", label: "My collaborations", sub: "Invites to payout", icon: "collab" },
  { href: "/creator/chat", label: "Messages", sub: "Brands & offers", icon: "chat" },
  { href: "/creator/wallet", label: "Withdraw", sub: "Your earnings", icon: "wallet" },
];

// Creator home — social-app styling (story rings, 3D phone, glass cards) over
// the same live data the dashboard always showed.
export default async function CreatorDashboardPage() {
  const profile = await getCurrentProfile();
  const [data, snapshots, score] = await Promise.all([
    getCreatorDashboardData(profile.id, profile.country),
    getEngagementSnapshots(profile.id),
    getInfluencerScore(profile.id),
  ]);
  const firstName = (profile.full_name || profile.username || "there").split(" ")[0];
  const cp = data.creatorProfile;
  const name = profile.full_name || profile.username || "Creator";
  const handle = profile.username ? `@${profile.username}` : null;
  const categoryLine = [cp?.categories?.[0], cp?.location].filter(Boolean).join(" · ") || "Creator";
  const earnings = fmtCurrencyLocalized(data.earningsThisMonth, profile.country);
  const completion = Math.round(data.profileCompletionPct);

  const earningsTrend =
    data.earningsLastMonth > 0
      ? {
          pct: Math.abs(Math.round(((data.earningsThisMonth - data.earningsLastMonth) / data.earningsLastMonth) * 100)),
          up: data.earningsThisMonth >= data.earningsLastMonth,
        }
      : null;

  // Headline from what's actually happening right now.
  const headline =
    data.invitations > 0
      ? { lead: `${data.invitations} brand${data.invitations === 1 ? " wants" : "s want"} to`, accent: "work with you" }
      : data.activeCollaborations > 0
        ? { lead: `${data.activeCollaborations} collab${data.activeCollaborations === 1 ? " is" : "s are"}`, accent: "in motion" }
        : { lead: "Let's land your", accent: "next brand deal" };
  const heroSub =
    data.upcomingDeliverables > 0
      ? `You have ${data.upcomingDeliverables} deliverable${data.upcomingDeliverables === 1 ? "" : "s"} coming up. Keep the momentum going.`
      : "Browse fresh collaborations, polish your media kit and let brands find you.";

  return (
    <div className="cs-dash">
      <section className="cs-hero">
        <div className="cs-card cs-hero-card">
          <div className="cs-hero-copy">
            <div className="cs-hi">Welcome back, {firstName} ✨</div>
            <h2>
              {headline.lead} <span className="cs-serif cs-gold">{headline.accent}</span>
            </h2>
            <p>{heroSub}</p>
            <div className="cs-row">
              <Link href="/creator/campaigns" className="cs-btn cs-btn-gold">
                Explore collaborations <Icon name="arrowRight" size={15} />
              </Link>
              <Link href="/creator/media-kit" className="cs-btn cs-btn-soft">
                Share media kit
              </Link>
            </div>
          </div>

          <div className="cs-stage" aria-hidden="true">
            <div className="cs-phone">
              <div className="cs-screen">
                <div className="cs-screen-who">
                  <span className="cs-ring sm">
                    <span className="cs-ring-in">
                      <span className="cs-ph" style={cp?.avatar_url ? { backgroundImage: `url('${cp.avatar_url}')` } : undefined}>
                        {!cp?.avatar_url && initialsOf(name)}
                      </span>
                    </span>
                  </span>
                  {handle ?? firstName}
                </div>
                <div className="cs-screen-prop" />
                <div className="cs-screen-cap">Your next post goes here ✨</div>
                <div className="cs-screen-rail">
                  <span>
                    <i className="heart" />
                    {data.avgEngagement > 0 ? `${data.avgEngagement.toFixed(1)}%` : "♥"}
                  </span>
                  <span>
                    <i />
                    {data.totalFollowers > 0 ? fmtNumber(data.totalFollowers) : "—"}
                  </span>
                </div>
              </div>
            </div>
            <div className="cs-chip cs-chip-1">
              <span className="cs-chip-ic pink">
                <Icon name="users" size={13} />
              </span>
              <div>
                {data.totalFollowers > 0 ? fmtNumber(data.totalFollowers) : "Connect socials"}
                <small>{data.totalFollowers > 0 ? "followers" : "to show your reach"}</small>
              </div>
            </div>
            <div className="cs-chip cs-chip-2">
              <span className="cs-chip-ic">
                <Icon name="mail" size={13} />
              </span>
              <div>
                {data.invitations} invite{data.invitations === 1 ? "" : "s"}
                <small>waiting for you</small>
              </div>
            </div>
            <div className="cs-chip cs-chip-3">
              <span className="cs-chip-ic">
                <Icon name="wallet" size={13} />
              </span>
              <div>
                {earnings}
                <small>earned this month</small>
              </div>
            </div>
          </div>
        </div>

        <div className="cs-card cs-profile">
          <div className="cs-profile-top">
            <span className="cs-ring lg">
              <span className="cs-ring-in">
                <span className="cs-ph" style={cp?.avatar_url ? { backgroundImage: `url('${cp.avatar_url}')` } : undefined}>
                  {!cp?.avatar_url && initialsOf(name)}
                </span>
              </span>
              <span className="cs-online" title="Online" />
            </span>
            <div className="cs-profile-id">
              <b>
                {name}
                {cp?.verified && <Icon name="checkCircle" size={15} className="cs-verified" />}
              </b>
              <span>{handle ? `${handle} · ` : ""}{categoryLine}</span>
            </div>
          </div>

          <div className="cs-pills">
            {data.totalFollowers > 0 && (
              <span className="cs-pill gold">
                <Icon name="users" size={12} /> {fmtNumber(data.totalFollowers)} followers
              </span>
            )}
            {data.avgEngagement > 0 && (
              <span className="cs-pill">
                <Icon name="trendUp" size={12} /> {data.avgEngagement.toFixed(1)}% engagement
              </span>
            )}
            {data.totalFollowers === 0 && data.avgEngagement === 0 && (
              <Link href="/creator/social" className="cs-pill gold">
                <Icon name="social" size={12} /> Connect your socials
              </Link>
            )}
          </div>

          {cp?.trust_line && <p className="cs-quote">&ldquo;{cp.trust_line}&rdquo;</p>}

          <div className="cs-completion">
            <div className="cs-donut" style={{ ["--p" as string]: `${completion}` }}>
              <span>{completion}%</span>
            </div>
            <div>
              <b>{completion >= 100 ? "Your profile is complete" : "Profile strength"}</b>
              <span>{completion >= 100 ? "Brands can see everything they need." : "Complete it to rank higher in brand search."}</span>
              {completion < 100 && (
                <Link href="/creator/profile/edit" className="cs-link">
                  Finish profile <Icon name="chevronRight" size={12} />
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      <nav className="cs-quick" aria-label="Quick actions">
        {QUICK.map((q) => (
          <Link href={q.href} className="cs-quick-item" key={q.href}>
            <span className="cs-quick-ic">
              <Icon name={q.icon} size={18} />
            </span>
            <span className="cs-quick-text">
              <b>{q.label}</b>
              <span>{q.sub}</span>
            </span>
          </Link>
        ))}
      </nav>

      <section className="cs-kpis">
        <div className="cs-card cs-kpi">
          <span className="cs-kpi-ic">
            <Icon name="wallet" size={18} />
          </span>
          <span className="cs-kpi-label">Earnings this month</span>
          <b className="cs-gold">{earnings}</b>
          {earningsTrend ? (
            <span className={`cs-delta ${earningsTrend.up ? "up" : "down"}`}>
              {earningsTrend.up ? "▲" : "▼"} {earningsTrend.pct}% vs last month
            </span>
          ) : (
            <span className="cs-kpi-note">This month</span>
          )}
        </div>
        <div className="cs-card cs-kpi">
          <span className="cs-kpi-ic">
            <Icon name="collab" size={18} />
          </span>
          <span className="cs-kpi-label">Active collaborations</span>
          <b>{data.activeCollaborations}</b>
          <span className="cs-kpi-note">{data.endingSoonCount > 0 ? `${data.endingSoonCount} ending this week` : "In progress now"}</span>
        </div>
        <div className="cs-card cs-kpi">
          <span className="cs-kpi-ic">
            <Icon name="checkCircle" size={18} />
          </span>
          <span className="cs-kpi-label">Completed collaborations</span>
          <b>{data.completedCount}</b>
          <span className="cs-kpi-note">{data.successRatePct !== null ? `${Math.round(data.successRatePct)}% success rate` : "Your track record"}</span>
        </div>
        <div className="cs-card cs-kpi">
          <span className="cs-kpi-ic">
            <Icon name="star" size={18} />
          </span>
          <span className="cs-kpi-label">Average rating</span>
          <b>{data.ratingCount > 0 ? `${data.avgRating.toFixed(1)} ★` : "—"}</b>
          <span className="cs-kpi-note">{data.ratingCount > 0 ? `From ${data.ratingCount} brand review${data.ratingCount === 1 ? "" : "s"}` : "No reviews yet"}</span>
        </div>
      </section>

      <InfluencerScoreCard data={score} />

      <section className="cs-grid">
        <div className="cs-card">
          <div className="cs-head">
            <h3>Active collaborations</h3>
            <Link href="/creator/collaborations" className="cs-link">
              View all <Icon name="chevronRight" size={12} />
            </Link>
          </div>
          {data.activeCampaignCards.length === 0 ? (
            <EmptyState
              icon="collab"
              title="No active collaborations right now"
              desc="Browse open collaborations to start your next one."
              action={
                <Link href="/creator/campaigns" className="cs-btn cs-btn-gold cs-btn-sm">
                  Browse collaborations
                </Link>
              }
              compact
            />
          ) : (
            <div className="cs-camps">
              {data.activeCampaignCards.map((c) => (
                <div className="cs-camp" key={c.id}>
                  <span className="cs-ring md">
                    <span className="cs-ring-in">
                      <span className="cs-ph">
                        {c.brandAvatarUrl ? <Image src={c.brandAvatarUrl} alt={c.brandName} fill sizes="44px" /> : initialsOf(c.brandName)}
                      </span>
                    </span>
                  </span>
                  <div className="cs-camp-text">
                    <b>{c.title}</b>
                    <span>{c.brandName}</span>
                    <div className="cs-camp-meta">
                      <span className={`badge badge-${c.badgeTone}`}>{c.badgeLabel}</span>
                      <span>{c.subText}</span>
                    </div>
                  </div>
                  <Link href={c.ctaHref} className={`cs-btn cs-btn-sm ${c.ctaLabel === "Upload Deliverable" ? "cs-btn-gold" : "cs-btn-soft"}`}>
                    {c.ctaLabel}
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="cs-col">
          <div className="cs-card">
            <div className="cs-head">
              <h3>Up next</h3>
              <Link href="/creator/calendar" className="cs-link">
                Calendar <Icon name="chevronRight" size={12} />
              </Link>
            </div>
            {data.upcomingMeetings.length === 0 ? (
              <EmptyState icon="calendar" title="Nothing scheduled" desc="Visits, deadlines and posting dates show up here." compact />
            ) : (
              <ul className="cs-sched">
                {data.upcomingMeetings.map((m, i) => {
                  const [day, mon] = m.date.split(" ");
                  return (
                    <li key={i}>
                      <span className="cs-date">
                        <b>{day}</b>
                        <small>{(mon ?? "").toUpperCase()}</small>
                      </span>
                      <span className="cs-sched-text">
                        <b>{m.title}</b>
                        <span>{m.type}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="cs-card">
            <div className="cs-head">
              <h3>Recent activity</h3>
              <Link href="/creator/notifications" className="cs-link">
                All <Icon name="chevronRight" size={12} />
              </Link>
            </div>
            {data.recentActivity.length === 0 ? (
              <EmptyState icon="notification" title="No recent activity" desc="Updates from your collaborations will show up here." compact />
            ) : (
              <ul className="cs-activity">
                {data.recentActivity.map((a) => (
                  <li key={a.id}>
                    <span className="cs-act-ic">
                      <Icon name={ACTIVITY_ICON[a.category] ?? "notification"} size={14} />
                    </span>
                    <span className="cs-act-text">
                      <b>{a.title}</b>
                      {a.sub && <span>{a.sub}</span>}
                    </span>
                    <time>{fmtRelativeTime(a.createdAt)}</time>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {data.socialAccounts.length === 0 ? (
        <div className="cs-card">
          <div className="cs-head">
            <h3>Social performance</h3>
          </div>
          <EmptyState
            icon="social"
            title="No social accounts connected"
            desc="Connect Instagram, YouTube or other platforms so brands can see your reach."
            action={
              <Link href="/creator/social" className="cs-btn cs-btn-gold cs-btn-sm">
                Connect an account
              </Link>
            }
            compact
          />
        </div>
      ) : (
        <div className="cs-social">
          <SocialPerformanceCard snapshots={snapshots} accounts={data.socialAccounts} />
        </div>
      )}

      <section className="cs-bottom">
        <div className="cs-card">
          <div className="cs-head">
            <h3>Performance snapshot</h3>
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
            <RingGauge pct={data.onTimeDeliveryPct} color="#e89bb4" label="On-time delivery" sub="of deliverables" />
          </div>
        </div>

        <div className="cs-card cs-coach">
          <span className="cs-coach-ic">
            <Icon name="ai" size={20} />
          </span>
          <div>
            <div className="cs-coach-title">
              AI Growth Coach <span className="cs-soon">Coming soon</span>
            </div>
            <p>Audience analysis, growth strategy and personalised content ideas for your niche.</p>
            <div className="cs-coach-list">
              {["Audience analysis", "Growth strategy", "Content suggestions", "Personalised insights"].map((t) => (
                <span key={t}>
                  <Icon name="checkCircle" size={12} /> {t}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
