import Link from "next/link";
import { getCreditBuckets } from "@/lib/credit-buckets";
import { CreditWalletCard } from "@/components/wallet/CreditWalletCard";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreatorDashboardData } from "./data";
import { InfluencerScoreCard } from "@/components/creator/InfluencerScoreCard";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { getInfluencerScore } from "@/lib/influencer-score";
import { getReviewsWithReviewers } from "@/lib/media-kit-data";
import { Icon, type IconName } from "@/components/icons/Icon";
import { hiddenAiMarketingRedirect } from "@/lib/ai-marketing";
import { fmtNumber, fmtRelativeTime } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { createClient } from "@/lib/supabase/server";
import { findStaleAccounts } from "@/lib/social-health";
import { ReconnectBanner } from "@/components/creator/ReconnectBanner";
import { ProfileSetupBar } from "@/components/creator/ProfileChecklist";
import { buildCreatorChecklist } from "@/lib/creator-checklist";

// Creator home — portfolio-style layout: a hero with the creator front and
// centre, then "sections" (overview, studio, reach, work, reviews, up next),
// on a charcoal (not black) canvas with soft grey cards. Same live data.

const ACTIVITY_ICON: Record<string, IconName> = {
  payment: "wallet",
  collaboration: "collab",
  campaign: "campaigns",
  message: "chat",
};

const STUDIO: { href: string; title: string; text: string; icon: IconName; cta: string }[] = [
  { href: "/creator/campaigns", title: "Find collaborations", text: "Open brand briefs that match your niche, reach and platforms.", icon: "discovery", cta: "Browse" },
  { href: "/creator/ai-studio", title: "AI Content Studio", text: "Captions, hashtags, scripts, images and short videos in seconds.", icon: "ai", cta: "Coming soon" },
  { href: "/creator/media-kit", title: "Media kit", text: "A public, shareable page with your reach, audience and rate card.", icon: "mediakit", cta: "Share" },
  { href: "/creator/wallet", title: "Wallet & payouts", text: "Protected earnings, withdrawals and invoices.", icon: "wallet", cta: "Open" },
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

export default async function CreatorDashboardPage() {
  const profile = await getCurrentProfile();
  const creditBuckets = await getCreditBuckets(profile);
  const supabase = await createClient();
  const [data, score, reviews, { data: syncRows }] = await Promise.all([
    getCreatorDashboardData(profile.id, profile.country),
    getInfluencerScore(profile.id),
    getReviewsWithReviewers(profile.id),
    supabase.from("social_accounts").select("platform, last_synced_at").eq("creator_id", profile.id),
  ]);
  const staleAccounts = findStaleAccounts(syncRows ?? [], new Date().getTime());
  const cp = data.creatorProfile;
  const name = profile.full_name || profile.username || "Creator";
  const firstName = name.split(" ")[0];
  const handle = profile.username ? `@${profile.username.replace(/^@/, "")}` : null;
  const niche = cp?.categories?.[0] ?? "Creator";
  const earnings = fmtCurrencyLocalized(data.earningsThisMonth, profile.country);
  const completion = Math.round(data.profileCompletionPct);
  const checklist = buildCreatorChecklist({
    avatarUrl: cp?.avatar_url,
    bio: cp?.bio,
    categories: cp?.categories,
    location: cp?.location,
    priceFrom: cp?.price_from,
    socials: data.socialAccounts.length,
    portfolio: data.portfolioCount,
    services: data.servicesCount,
  });
  // The sign-in session id: hiding a bar lasts until the next login.
  const { data: claimsData } = await supabase.auth.getClaims();
  const sessionKey = String((claimsData?.claims as { session_id?: string } | undefined)?.session_id ?? profile.id);
  const available = (cp?.availability ?? "Available") === "Available";
  const accounts = [...data.socialAccounts].sort((a, b) => b.followers - a.followers);
  const maxFollowers = Math.max(1, ...accounts.map((a) => a.followers));

  const headline =
    data.invitations > 0
      ? { lead: `${data.invitations} brand${data.invitations === 1 ? " wants" : "s want"} to`, accent: "work with you" }
      : data.activeCollaborations > 0
        ? { lead: `${data.activeCollaborations} collab${data.activeCollaborations === 1 ? " is" : "s are"}`, accent: "in motion" }
        : { lead: "Let's land your", accent: "next brand deal" };
  const heroSub =
    cp?.bio ||
    (data.upcomingDeliverables > 0
      ? `You have ${data.upcomingDeliverables} deliverable${data.upcomingDeliverables === 1 ? "" : "s"} coming up. Keep the momentum going.`
      : "Browse fresh collaborations, polish your media kit and let brands find you.");

  const stats = [
    { value: String(data.activeCollaborations), label: "Active collabs" },
    { value: String(data.completedCount), label: "Completed" },
    { value: data.ratingCount > 0 ? `${data.avgRating.toFixed(1)}★` : "—", label: data.ratingCount > 0 ? `${data.ratingCount} reviews` : "Rating" },
    { value: `${Math.round(data.onTimeDeliveryPct)}%`, label: "On-time delivery" },
  ];

  return (
    <div className="db">
      <ProfileSetupBar
        items={checklist.items.filter((i) => !i.done).map(({ key, label, hint, href, cta, icon }) => ({ key, label, hint, href, cta, icon }))}
        pct={checklist.pct}
        sessionKey={sessionKey}
      />
      <ReconnectBanner accounts={staleAccounts} />
      {/* ---------------- Hero ---------------- */}
      <section className="db-hero">
        <div className="db-hero-copy">
          <span className="db-eyebrow">Hello, {firstName}</span>
          <h1>
            {headline.lead} <em>{headline.accent}</em>
          </h1>
          <p className="db-role">
            {niche} creator{cp?.location ? ` · ${cp.location}` : ""}
          </p>
          <p className="db-lead">{heroSub}</p>
          <div className="db-cta">
            <Link href="/creator/campaigns" className="db-btn primary">
              Explore collaborations <Icon name="arrowRight" size={15} />
            </Link>
            <Link href="/creator/media-kit" className="db-btn ghost">
              View media kit <Icon name="mediakit" size={14} />
            </Link>
          </div>
          <div className={`db-avail${available ? "" : " off"}`}>
            <i /> {available ? "Available for collaborations" : (cp?.availability ?? "Busy")}
          </div>
          {accounts.length > 0 ? (
            <div className="db-socials">
              {accounts.map((a) => (
                <Link href="/creator/social" key={a.platform} className="db-social" title={`${a.platform} · ${fmtNumber(a.followers)}`}>
                  <PlatformBadge name={a.platform} iconOnly />
                </Link>
              ))}
            </div>
          ) : (
            <Link href="/creator/social" className="db-link">
              Connect your socials <Icon name="arrowRight" size={12} />
            </Link>
          )}
        </div>

        <div className="db-hero-visual" aria-hidden="true">
          <div className="db-orbit">
            <span className="db-ring r1" />
            <span className="db-ring r2" />
            <span className="db-photo" style={cp?.avatar_url ? { backgroundImage: `url('${cp.avatar_url}')` } : undefined}>
              {!cp?.avatar_url && <Icon name="creators" size={80} />}
            </span>
            <span className="db-float f1">
              <Icon name="users" size={13} />
              <b>{data.totalFollowers > 0 ? fmtNumber(data.totalFollowers) : "—"}</b> followers
            </span>
            <span className="db-float f2">
              <Icon name="trendUp" size={13} />
              <b>{data.avgEngagement > 0 ? `${data.avgEngagement.toFixed(1)}%` : "—"}</b> engagement
            </span>
            <span className="db-float f3">
              <Icon name="mail" size={13} />
              <b>{data.invitations}</b> invite{data.invitations === 1 ? "" : "s"}
            </span>
            <span className="db-float f4">
              <Icon name="wallet" size={13} />
              <b>{earnings}</b> this month
            </span>
          </div>
        </div>
      </section>

      {/* ---------------- Overview ---------------- */}
      <section className="db-section db-overview">
        <div>
          <SectionHead eyebrow="Overview" title="Your creator business" accent="at a glance" />
          <p className="db-text">
            {cp?.trust_line ||
              "Everything brands look at before they reach out — your track record, reliability and reputation — built from real collaborations on BrandGills."}
          </p>
          <div className="db-stats">
            {stats.map((s) => (
              <div className="db-stat" key={s.label}>
                <b>{s.value}</b>
                <span>{s.label}</span>
              </div>
            ))}
          </div>
          <Link href="/creator/media-kit" className="db-btn ghost sm">
            Download media kit <Icon name="download" size={13} />
          </Link>
        </div>
        <div className="db-card db-info">
          <ul>
            <li>
              <span className="ic">
                <Icon name="users" size={19} />
              </span>
              <span>Name</span>
              <b>{name}</b>
            </li>
            {handle && (
              <li>
                <span className="ic">
                  <Icon name="link" size={19} />
                </span>
                <span>Handle</span>
                <b>{handle}</b>
              </li>
            )}
            <li>
              <span className="ic">
                <Icon name="globe" size={19} />
              </span>
              <span>Location</span>
              <b>{cp?.location || "—"}</b>
            </li>
            <li>
              <span className={`ic${available ? " ic-on" : ""}`}>
                <Icon name="clock" size={19} />
              </span>
              <span>Availability</span>
              <b>
                <i className={`db-info-dot${available ? "" : " off"}`} />
                {cp?.availability ?? "Available"}
              </b>
            </li>
            <li>
              <span className="ic ic-gold">
                <Icon name="checkCircle" size={19} />
              </span>
              <span>Profile</span>
              <b>{completion}% complete</b>
            </li>
          </ul>
          <div className="db-bar">
            <i style={{ width: `${completion}%` }} />
          </div>
          {completion < 100 && (
            <Link href="/creator/profile/edit" className="db-link">
              Finish your profile <Icon name="arrowRight" size={12} />
            </Link>
          )}
          <div className="db-sign">{name}</div>
        </div>
      </section>

      {/* ---------------- Credits: plan credits and top-up credits apart ---------------- */}
      <section className="db-section">
        <CreditWalletCard buckets={creditBuckets} creditsHref="/creator/credits" plansHref="/creator/membership" hasPlan={creditBuckets.planActive} />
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

      {/* ---------------- Reach ---------------- */}
      <section className="db-section db-reach">
        <div>
          <SectionHead eyebrow="Your reach" title="Channels &" accent="performance" />
          {accounts.length === 0 ? (
            <div className="db-empty">
              <Icon name="social" size={20} />
              <span>Connect Instagram, YouTube or other platforms so brands can see your reach.</span>
              <Link href="/creator/social" className="db-btn primary sm">
                Connect an account
              </Link>
            </div>
          ) : (
            <div className="db-bars">
              {accounts.map((a) => (
                <div className="db-bar-row" key={a.platform}>
                  <div className="db-bar-top">
                    <span>
                      <PlatformBadge name={a.platform} iconOnly /> {a.platform}
                    </span>
                    <b>
                      {fmtNumber(a.followers)} <small>· {a.engagement}% ER</small>
                    </b>
                  </div>
                  <div className="db-bar">
                    <i style={{ width: `${Math.max(4, (a.followers / maxFollowers) * 100)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="db-tiles">
          {[
            { icon: "users" as IconName, value: data.totalFollowers > 0 ? fmtNumber(data.totalFollowers) : "—", label: "Total reach" },
            { icon: "trendUp" as IconName, value: data.avgEngagement > 0 ? `${data.avgEngagement.toFixed(1)}%` : "—", label: "Avg. engagement" },
            { icon: "wallet" as IconName, value: earnings, label: "Earned this month" },
            { icon: "collab" as IconName, value: String(data.activeCollaborations), label: "Live collabs" },
            { icon: "upload" as IconName, value: String(data.upcomingDeliverables), label: "Deliverables due" },
            { icon: "mail" as IconName, value: String(data.invitations), label: "Brand invites" },
          ].map((t) => (
            <div className="db-card db-tile" key={t.label}>
              <Icon name={t.icon} size={18} />
              <b>{t.value}</b>
              <span>{t.label}</span>
            </div>
          ))}
        </div>
      </section>

      <InfluencerScoreCard data={score} />

      {/* ---------------- Work ---------------- */}
      <section className="db-section">
        <SectionHead
          eyebrow="Active work"
          title="Collaborations"
          accent="in motion"
          action={
            <Link href="/creator/collaborations" className="db-btn ghost sm">
              View all <Icon name="arrowRight" size={13} />
            </Link>
          }
        />
        {data.activeCampaignCards.length === 0 ? (
          <div className="db-empty">
            <Icon name="collab" size={20} />
            <span>No active collaborations right now.</span>
            <Link href="/creator/campaigns" className="db-btn primary sm">
              Browse collaborations
            </Link>
          </div>
        ) : (
          <div className="db-projects">
            {data.activeCampaignCards.slice(0, 6).map((c) => (
              <div className="db-card db-project" key={c.id}>
                <div className="db-project-top">
                  <span className="db-avatar" style={c.brandAvatarUrl ? { backgroundImage: `url('${c.brandAvatarUrl}')` } : undefined}>
                    {!c.brandAvatarUrl && <Icon name="creators" size={20} />}
                  </span>
                  <div>
                    <b>{c.title}</b>
                    <span>{c.brandName}</span>
                  </div>
                  <Link href={c.ctaHref} className="db-icon-btn" aria-label={c.ctaLabel} title={c.ctaLabel}>
                    <Icon name="external" size={14} />
                  </Link>
                </div>
                <div className="db-tags">
                  <span className={`db-tag ${c.badgeTone}`}>{c.badgeLabel}</span>
                  <span className="db-tag">{c.subText}</span>
                </div>
                <Link href={c.ctaHref} className={`db-btn ${c.ctaLabel === "Upload Deliverable" ? "primary" : "ghost"} sm`}>
                  {c.ctaLabel} <Icon name="arrowRight" size={12} />
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ---------------- Reviews ---------------- */}
      <section className="db-section">
        <SectionHead eyebrow="Testimonials" title="What brands" accent="say" />
        {reviews.length === 0 ? (
          <div className="db-empty">
            <Icon name="star" size={20} />
            <span>Complete a collaboration and your first brand review will appear here.</span>
          </div>
        ) : (
          <div className="db-quotes">
            {reviews.slice(0, 3).map((r, i) => (
              <figure className="db-card db-quote" key={i}>
                <blockquote>&ldquo;{r.comment || "Great to work with."}&rdquo;</blockquote>
                <figcaption>
                  <span className="db-avatar sm" style={r.reviewerAvatarUrl ? { backgroundImage: `url('${r.reviewerAvatarUrl}')` } : undefined}>
                    {!r.reviewerAvatarUrl && <Icon name="creators" size={16} />}
                  </span>
                  <span>
                    <b>{r.reviewerName}</b>
                    <small>{fmtRelativeTime(r.created_at)}</small>
                  </span>
                  <span className="db-stars" aria-label={`${r.rating} out of 5`}>
                    {"★★★★★".slice(0, Math.round(r.rating))}
                    <i>{"★★★★★".slice(Math.round(r.rating))}</i>
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>

      {/* ---------------- Up next ---------------- */}
      <section className="db-section db-two">
        <div className="db-card db-panel">
          <div className="db-panel-head">
            <b>Up next</b>
            <Link href="/creator/calendar" className="db-link">
              Calendar <Icon name="arrowRight" size={12} />
            </Link>
          </div>
          {data.upcomingMeetings.length === 0 ? (
            <p className="db-muted">Visits, deadlines and posting dates show up here.</p>
          ) : (
            <ul className="db-sched">
              {data.upcomingMeetings.map((m, i) => {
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
            <Link href="/creator/notifications" className="db-link">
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
    </div>
  );
}
