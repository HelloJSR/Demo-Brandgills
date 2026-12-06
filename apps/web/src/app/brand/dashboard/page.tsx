import Link from "next/link";
import { getCreditBuckets } from "@/lib/credit-buckets";
import { CreditWalletCard } from "@/components/wallet/CreditWalletCard";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getBrandDashboardData } from "./data";
import { CountrySettingCard } from "@/components/account/CountrySettingCard";
import { Icon, type IconName } from "@/components/icons/Icon";
import { hiddenAiMarketingRedirect } from "@/lib/ai-marketing";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDateRange, fmtRelativeTime } from "@/lib/format";
import { orgLabel } from "@/lib/portal";

// Brand home — same portfolio-style layout as the Creator dashboard (hero,
// overview, studio, work, campaigns, up next) on the charcoal canvas.

const ACTIVITY_ICON: Record<string, IconName> = {
  payment: "wallet",
  collaboration: "collab",
  campaign: "campaigns",
  message: "chat",
};

const STUDIO: { href: string; title: string; text: string; icon: IconName; cta: string }[] = [
  { href: "/brand/campaigns/new", title: "Post a campaign brief", text: "Describe the collaboration, set the budget and let creators apply.", icon: "campaigns", cta: "Post" },
  { href: "/brand/discovery", title: "Discover creators", text: "Search by niche, reach, engagement and audience — then invite.", icon: "discovery", cta: "Search" },
  { href: "/brand/ai-studio", title: "AI Content Studio", text: "Ad copy, captions, blogs, posters and short videos in seconds.", icon: "ai", cta: "Coming soon" },
  { href: "/brand/wallet", title: "Wallet & secured funds", text: "Top up, secure funds and track every payout to creators.", icon: "wallet", cta: "Open" },
];

function SectionHead({ eyebrow, title, accent, action }: { eyebrow: string; title: string; accent?: string; action?: React.ReactNode }) {
  return (
    <div className="db-head">
      <div>
        <span className="db-eyebrow">{eyebrow}</span>
        <h2>
          {title} {accent && <em>{accent}</em>}
        </h2>
      </div>
      {action}
    </div>
  );
}

export default async function BrandDashboardPage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const { denied } = await searchParams;
  const profile = await getCurrentProfile();
  const creditBuckets = await getCreditBuckets(profile);
  const org = orgLabel(profile);
  const data = await getBrandDashboardData(profile.id);
  // Agencies enter a team size ("5-10") at signup in the same field brands use for their industry.
  const teamSize = org === "Agency" && /^d/.test(data.category ?? "");
  const money = (n: number | null) => fmtCurrencyLocalized(n, profile.country);
  const firstName = (profile.business_name || profile.full_name || profile.username || "there").split(" ")[0];
  const completion = Math.round(data.profileCompletionPct);
  const live = data.campaignMetrics.activeCount;

  const headline =
    data.pendingInvitations > 0
      ? { lead: `${data.pendingInvitations} creator${data.pendingInvitations === 1 ? " is" : "s are"}`, accent: "reviewing your invite" }
      : data.active > 0
        ? { lead: `${data.active} collaboration${data.active === 1 ? " is" : "s are"}`, accent: "in motion" }
        : { lead: "Let's find your", accent: "next creator" };
  const heroSub =
    data.tagline ||
    (live > 0
      ? `${live} campaign${live === 1 ? "" : "s"} live with ${money(data.campaignMetrics.escrowLocked)} secured.`
      : "Post a brief or invite a creator directly — payments stay secured until you approve the content.");

  const stats = [
    { value: String(data.active), label: "Active collabs" },
    { value: String(data.completed), label: "Completed" },
    { value: data.successRatePct !== null ? `${Math.round(data.successRatePct)}%` : "—", label: "Success rate" },
    { value: data.applicationResponseRatePct !== null ? `${Math.round(data.applicationResponseRatePct)}%` : "—", label: "Applications reviewed" },
  ];

  return (
    <div className="db">
      {denied && <div className="auth-error">That page needs a higher role in this workspace — ask the {org.toLowerCase()} owner or an admin.</div>}
      {/* ---------------- Hero ---------------- */}
      <section className="db-hero">
        <div className="db-hero-copy">
          <span className="db-eyebrow">Hello, {firstName}</span>
          <h1>
            {headline.lead} <em>{headline.accent}</em>
          </h1>
          <p className="db-role">
            {org === "Agency" ? `Agency${data.category ? (teamSize ? ` · Team ${data.category}` : ` · ${data.category}`) : ""}` : data.category ? `${data.category} brand` : "Brand"} · {data.brandName}
          </p>
          <p className="db-lead">{heroSub}</p>
          <div className="db-cta">
            <Link href="/brand/campaigns/new" className="db-btn primary">
              Post a campaign brief <Icon name="arrowRight" size={15} />
            </Link>
            <Link href="/brand/discovery" className="db-btn ghost">
              Find creators <Icon name="arrowRight" size={14} />
            </Link>
          </div>
          <div className="db-avail">
            <i /> {live > 0 ? `${live} campaign${live === 1 ? "" : "s"} live` : "No live campaigns"}
          </div>
          {data.website && (
            <a href={data.website} target="_blank" rel="noreferrer noopener" className="db-link">
              {data.website.replace(/^https?:\/\//, "").replace(/\/$/, "")} <Icon name="external" size={12} />
            </a>
          )}
        </div>

        <div className="db-hero-visual" aria-hidden="true">
          <div className="db-orbit">
            <span className="db-ring r1" />
            <span className="db-ring r2" />
            <span className="db-photo" style={data.logoUrl ? { backgroundImage: `url('${data.logoUrl}')` } : undefined}>
              {!data.logoUrl && <Icon name="creators" size={80} />}
            </span>
            <span className="db-float f1">
              <Icon name="campaigns" size={13} />
              <b>{live}</b> live campaign{live === 1 ? "" : "s"}
            </span>
            <span className="db-float f2">
              <Icon name="lock" size={13} />
              <b>{money(data.campaignMetrics.escrowLocked)}</b> secured
            </span>
            <span className="db-float f3">
              <Icon name="mail" size={13} />
              <b>{data.pendingInvitations}</b> pending invite{data.pendingInvitations === 1 ? "" : "s"}
            </span>
            <span className="db-float f4">
              <Icon name="users" size={13} />
              <b>{data.campaignMetrics.slotsTotal}</b> creator slots
            </span>
          </div>
        </div>
      </section>

      {/* ---------------- Overview ---------------- */}
      <section className="db-section db-overview">
        <div>
          <SectionHead eyebrow="Overview" title={`Your ${org.toLowerCase()}`} accent="at a glance" />
          <p className="db-text">How your creator programme is doing — collaborations, results and how quickly you respond to applications.</p>
          <div className="db-stats">
            {stats.map((s) => (
              <div className="db-stat" key={s.label}>
                <b>{s.value}</b>
                <span>{s.label}</span>
              </div>
            ))}
          </div>
          <div className="db-cta">
            <Link href="/brand/wallet" className="db-btn ghost sm">
              Wallet {money(profile.wallet_balance ?? 0)} · {profile.credits ?? 0} credits <Icon name="arrowRight" size={13} />
            </Link>
          </div>
        </div>
        <div className="db-card db-info">
          <ul>
            <li>
              <Icon name="building" size={15} />
              <span>{org}</span>
              <b>{data.brandName}</b>
            </li>
            <li>
              <Icon name="target" size={15} />
              <span>{teamSize ? "Team size" : "Category"}</span>
              <b>{data.category || "—"}</b>
            </li>
            <li>
              <Icon name="wallet" size={15} />
              <span>Committed</span>
              <b>{money(data.totalCommitted)}</b>
            </li>
            <li>
              <Icon name="checkCircle" size={15} />
              <span>Profile</span>
              <b>{completion}% complete</b>
            </li>
          </ul>
          <div className="db-bar">
            <i style={{ width: `${completion}%` }} />
          </div>
          {completion < 100 && (
            <Link href="/brand/profile" className="db-link">
              Finish your {org.toLowerCase()} profile <Icon name="arrowRight" size={12} />
            </Link>
          )}
          <div className="db-sign">{data.brandName}</div>
        </div>
      </section>

      {/* ---------------- Credits: plan credits and top-up credits apart ---------------- */}
      <section className="db-section">
        <CreditWalletCard buckets={creditBuckets} creditsHref="/brand/credits" plansHref="/brand/membership" hasPlan={creditBuckets.planActive} />
      </section>

      {/* ---------------- Studio ---------------- */}
      <section className="db-section">
        <SectionHead eyebrow="What you can do" title="Your" accent="studio" />
        <div className="db-services">
          {STUDIO.filter((s) => !hiddenAiMarketingRedirect(s.href)).map((s) => (
            <Link href={s.href} className="db-card db-service" key={s.href}>
              <span className="db-service-ic">
                <Icon name={s.icon} size={24} />
              </span>
              <b>{s.title}</b>
              <p>{s.text}</p>
              <span className="db-more">
                {s.cta} <Icon name="arrowRight" size={12} />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* ---------------- Work ---------------- */}
      <section className="db-section">
        <SectionHead
          eyebrow="Active work"
          title="Collaborations"
          accent="in motion"
          action={
            <Link href="/brand/collaborations" className="db-btn ghost sm">
              View all <Icon name="arrowRight" size={13} />
            </Link>
          }
        />
        {data.activeCollabCards.length === 0 ? (
          <div className="db-empty">
            <Icon name="collab" size={20} />
            <span>No active collaborations yet.</span>
            <Link href="/brand/discovery" className="db-btn primary sm">
              Find creators
            </Link>
          </div>
        ) : (
          <div className="db-projects">
            {data.activeCollabCards.slice(0, 6).map((c) => (
              <div className="db-card db-project" key={c.id}>
                <div className="db-project-top">
                  <span className="db-avatar" style={c.creatorAvatarUrl ? { backgroundImage: `url('${c.creatorAvatarUrl}')` } : undefined}>
                    {!c.creatorAvatarUrl && <Icon name="creators" size={20} />}
                  </span>
                  <div>
                    <b>{c.campaignTitle}</b>
                    <span>
                      {c.creatorName} · {money(c.amount)}
                    </span>
                  </div>
                  <Link href={c.ctaHref} className="db-icon-btn" aria-label={c.ctaLabel} title={c.ctaLabel}>
                    <Icon name="external" size={14} />
                  </Link>
                </div>
                <div className="db-tags">
                  <span className={`db-tag ${c.badgeTone}`}>{c.badgeLabel}</span>
                  <span className="db-tag">{c.subText}</span>
                </div>
                <Link href={c.ctaHref} className={`db-btn ${c.badgeTone === "gold" ? "primary" : "ghost"} sm`}>
                  {c.ctaLabel} <Icon name="arrowRight" size={12} />
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ---------------- Campaigns ---------------- */}
      <section className="db-section">
        <SectionHead
          eyebrow="Campaign briefs"
          title="Your"
          accent="campaigns"
          action={
            <Link href="/brand/campaigns" className="db-btn ghost sm">
              All campaigns <Icon name="arrowRight" size={13} />
            </Link>
          }
        />
        {data.recentCampaigns.length === 0 ? (
          <div className="db-empty">
            <Icon name="campaigns" size={20} />
            <span>You haven&apos;t posted a campaign brief yet.</span>
            <Link href="/brand/campaigns/new" className="db-btn primary sm">
              Post your first brief
            </Link>
          </div>
        ) : (
          <div className="db-projects">
            {data.recentCampaigns.map((c) => (
              <Link href={`/brand/campaigns/${c.id}`} className="db-card db-project" key={c.id}>
                <div className="db-project-top">
                  <span className="db-avatar" style={c.cover_url ? { backgroundImage: `url('${c.cover_url}')` } : undefined}>
                    {!c.cover_url && <Icon name="campaigns" size={16} />}
                  </span>
                  <div>
                    <b>{c.title}</b>
                    <span>
                      {c.category || "Uncategorized"} · {c.eligibility?.open_slots ? "no slot limit" : `${c.creator_slots} slot${c.creator_slots === 1 ? "" : "s"}`}
                    </span>
                  </div>
                </div>
                <div className="db-tags">
                  <span className="db-tag gold">{money(c.budget)}</span>
                  <span className="db-tag">{String(c.status).replace(/_/g, " ")}</span>
                  <span className="db-tag">{fmtDateRange(c.start_date, c.application_deadline)}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* ---------------- Up next ---------------- */}
      <section className="db-section db-two">
        <div className="db-card db-panel">
          <div className="db-panel-head">
            <b>Up next</b>
            <Link href="/brand/calendar" className="db-link">
              Calendar <Icon name="arrowRight" size={12} />
            </Link>
          </div>
          {data.upcomingEvents.length === 0 ? (
            <p className="db-muted">Visits, deadlines and launch dates show up here.</p>
          ) : (
            <ul className="db-sched">
              {data.upcomingEvents.map((m, i) => {
                const [day, mon] = m.date.split(" ");
                return (
                  <li key={i}>
                    <span className="db-date">
                      <b>{day}</b>
                      <small>{(mon ?? "").toUpperCase()}</small>
                    </span>
                    <span>
                      <b>{m.title}</b>
                      <small>{m.type}</small>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="db-card db-panel">
          <div className="db-panel-head">
            <b>Recent activity</b>
            <Link href="/brand/notifications" className="db-link">
              All <Icon name="arrowRight" size={12} />
            </Link>
          </div>
          {data.recentActivity.length === 0 ? (
            <p className="db-muted">Updates from your collaborations will show up here.</p>
          ) : (
            <ul className="db-activity">
              {data.recentActivity.map((a) => (
                <li key={a.id}>
                  <span className="db-act-ic">
                    <Icon name={ACTIVITY_ICON[a.category] ?? "notification"} size={14} />
                  </span>
                  <span>
                    <b>{a.title}</b>
                    {a.sub && <small>{a.sub}</small>}
                  </span>
                  <time>{fmtRelativeTime(a.createdAt)}</time>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="db-section">
        <CountrySettingCard country={profile.country} />
      </section>
    </div>
  );
}
