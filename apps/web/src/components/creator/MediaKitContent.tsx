import type { ReactNode } from "react";
import Image from "next/image";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { AudienceInsights } from "@/components/creator/AudienceInsights";
import { RateCardSection } from "@/components/creator/RateCardSection";
import { BrandReviewCard } from "@/components/creator/BrandReviewCard";
import { fmtNumber } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { totalFollowers, weightedEngagement, ratingSummary } from "@/lib/creator-stats";
import type { CreatorProfile, CreatorService } from "@brandgills/shared";
import type { ReviewWithReviewer } from "@/lib/media-kit-data";

export interface MediaKitData {
  name: string;
  creatorProfile: CreatorProfile | null;
  socialAccounts: { platform: string; handle: string | null; followers: number; engagement: number; last_synced_at: string | null }[];
  portfolioItems: { brand_name: string; campaign_name: string | null; platform: string | null; result_text: string | null; cover_url: string | null }[];
  services: CreatorService[];
  reviews: ReviewWithReviewer[];
  onTimeRate: { pct: number | null; total: number };
  /** Omitted on the public media kit. */
  membershipPlan?: string | null;
  /** Brand's view only: the creator's own intro (cleaned while they're locked). */
  about?: string | null;
  /** Brand's view only: deals across all brands. */
  pastCollabs?: { total: number; completed: number; inProgress: number };
}

/** `country` is the VIEWER's country (the creator on their own kit, the brand
 *  in Discovery) — every price is shown in that currency. */
export function MediaKitContent({
  data,
  footerAction,
  country,
  afterHero,
  heroActions,
  editableServices,
}: {
  data: MediaKitData;
  footerAction: ReactNode;
  country: string | null;
  /** Shown right under the profile banner (share link, influencer score). */
  afterHero?: ReactNode;
  /** Top-right of the profile banner (the ⋮ menu). */
  heroActions?: ReactNode;
  /** The creator's own kit: Services & pricing can be added to / edited / removed right here. */
  editableServices?: boolean;
}) {
  const { name, creatorProfile, portfolioItems, services, reviews, onTimeRate, membershipPlan, about, pastCollabs } = data;
  const accounts = data.socialAccounts;
  const followers = totalFollowers(accounts);
  const engagement = weightedEngagement(accounts);
  const { avg: rating, count: ratingCount } = ratingSummary(reviews);
  const categories = creatorProfile?.categories ?? [];
  const certifications = Array.isArray(creatorProfile?.certifications) ? creatorProfile.certifications : [];
  const niche = categories[0] || "Creator";
  const location = creatorProfile?.location;

  const hasCoverPhoto = !!creatorProfile?.cover_url;
  const heroStyle = hasCoverPhoto
    ? {
        backgroundImage: `linear-gradient(90deg,rgba(7,7,8,.6),rgba(7,7,8,.32) 55%,rgba(7,7,8,.08)),url('${creatorProfile!.cover_url}')`,
      }
    : undefined;

  return (
    <>
      <div className={`media-kit-hero mb-16${hasCoverPhoto ? "" : " media-kit-hero-fallback"}`} style={heroStyle}>
        <div className="mk-eyebrow">OFFICIAL CREATOR MEDIA KIT · {new Date().getFullYear()}</div>
        {heroActions && <div className="mk-hero-actions">{heroActions}</div>}
        <div className="flex items-center gap-16">
          <div className="creator-photo mk-photo">
            {creatorProfile?.avatar_url ? (
              <Image src={creatorProfile.avatar_url} alt={name} fill sizes="116px" />
            ) : (
              <div className="avatar"><Icon name="creators" size={40} /></div>
            )}
          </div>
          <div>
            <h2 className="mk-hero-name" style={{ fontSize: 22 }}>
              {name} {creatorProfile?.verified && <VerifiedBadge size={18} title="Verified creator" />}
            </h2>
            <div className="mk-hero-sub">
              {niche}
              {location ? ` · ${location}` : ""}
            </div>
            <div className="flex gap-8 mt-10" style={{ flexWrap: "wrap" }}>
              {categories.map((c) => (
                <span className="badge badge-gold" key={c}>
                  {c}
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="mk-trust">{creatorProfile?.trust_line || "Available for new collaborations"}</div>
      </div>

      {afterHero}

      <div className="mk-proof-strip">
        <div>
          <span>Total community</span>
          <b>{fmtNumber(followers)}</b>
          <small>
            Across {accounts.length} verified channel{accounts.length === 1 ? "" : "s"}
          </small>
        </div>
        <div>
          <span>Avg. engagement</span>
          <b>{engagement}%</b>
          <small>Weighted by channel size</small>
        </div>
        <div>
          <span>Brand rating</span>
          <b>{ratingCount > 0 ? `${rating} ★` : "—"}</b>
          <small>{ratingCount > 0 ? `From ${ratingCount} collaboration${ratingCount === 1 ? "" : "s"}` : "No reviews yet"}</small>
        </div>
        <div>
          <span>Starting rate</span>
          <b>{creatorProfile?.price_from ? fmtCurrencyLocalized(creatorProfile.price_from, country) : "—"}</b>
          <small>Flexible campaign bundles</small>
        </div>
      </div>

      {pastCollabs && (
        <section className="mk-section">
          <div className="mk-section-head">
            <div>
              <span>TRACK RECORD</span>
              <h2>Past collaborations</h2>
            </div>
            <p>Deals this creator has taken on through BrandGills.</p>
          </div>
          <div className="mk-rate-stats">
            <div>
              <span>Total collaborations</span>
              <b>{fmtNumber(pastCollabs.total)}</b>
              <small>Agreed with brands</small>
            </div>
            <div>
              <span>Completed</span>
              <b>{fmtNumber(pastCollabs.completed)}</b>
              <small>Delivered and closed</small>
            </div>
            <div>
              <span>In progress</span>
              <b>{fmtNumber(pastCollabs.inProgress)}</b>
              <small>Running right now</small>
            </div>
          </div>
        </section>
      )}

      {(about || (pastCollabs && (creatorProfile?.languages?.length ?? 0) > 0)) && (
        <section className="mk-section">
          <div className="mk-section-head">
            <div>
              <span>ABOUT</span>
              <h2>About this creator</h2>
            </div>
          </div>
          <div className="card mk-about">
            {about && <p>{about}</p>}
            {(creatorProfile?.languages?.length ?? 0) > 0 && (
              <div className="flex gap-8" style={{ flexWrap: "wrap" }}>
                {creatorProfile?.languages.map((l) => (
                  <span className="badge badge-neutral" key={l}>
                    {l}
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      <section className="mk-section">
        <div className="mk-section-head">
          <div>
            <span>PERFORMANCE SNAPSHOT</span>
            <h2>Reach and channel strength</h2>
          </div>
          <p>Where this creator&apos;s audience currently lives, by platform.</p>
        </div>
        <div className="mk-performance-grid">
          <div className="card mk-trend-card">
            <div className="mk-trend-top">
              <div>
                <span>Total content reach</span>
                <b>{fmtNumber(followers)}</b>
                <small>Live from connected accounts</small>
              </div>
            </div>
            {accounts.some((a) => a.last_synced_at) ? (
              <p style={{ marginTop: 16 }}>Reach trend over time will appear here once accounts have synced for a few months.</p>
            ) : (
              <EmptyState icon="social" title="No sync history yet" compact />
            )}
          </div>
          <div className="card mk-channel-card">
            <div className="card-header">
              <h3>Channel contribution</h3>
              <span>Followers · ER</span>
            </div>
            {accounts.length === 0 ? (
              <EmptyState icon="social" title="No accounts connected" compact />
            ) : (
              accounts.map((a) => {
                const share = followers > 0 ? Math.round((a.followers / followers) * 100) : 0;
                return (
                  <div className="mk-channel-row" key={a.platform}>
                    <div>
                      <PlatformBadge name={a.platform} />
                      <small>{a.handle}</small>
                    </div>
                    <div className="channel-share">
                      <span>
                        <i style={{ width: `${share}%` }} />
                      </span>
                      <small>{share}% of community</small>
                    </div>
                    <b>
                      {fmtNumber(a.followers)}
                      <small>{a.engagement}% ER</small>
                    </b>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      <section className="mk-section">
        <div className="mk-section-head">
          <div>
            <span>AUDIENCE FIT</span>
            <h2>Who this creator reaches</h2>
          </div>
          <p>Clear campaign-fit signals, not just demographic totals.</p>
        </div>
        <AudienceInsights genderFemalePct={creatorProfile?.gender_female_pct ?? null} ageBands={creatorProfile?.age_bands ?? null} />
      </section>

      {certifications.length > 0 && (
        <section className="mk-section">
          <div className="mk-section-head">
            <div>
              <span>CREDENTIALS</span>
              <h2>Certifications</h2>
            </div>
            <p>Courses and certificates this creator holds.</p>
          </div>
          <div className="mk-certs">
            {certifications.map((c, i) => (
              <div className="mk-cert" key={i}>
                <span className="mk-cert-ic">
                  <Icon name="checkCircle" size={16} />
                </span>
                <div>
                  <b>
                    {c.url ? (
                      <a href={c.url} target="_blank" rel="noreferrer noopener">
                        {c.title}
                      </a>
                    ) : (
                      c.title
                    )}
                  </b>
                  <small>{[c.issuer, c.year].filter(Boolean).join(" · ")}</small>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mk-section">
        <div className="mk-section-head">
          <div>
            <span>BRAND EXPERIENCE</span>
            <h2>Selected campaign outcomes</h2>
          </div>
          <p>Recent work with measurable content results.</p>
        </div>
        {portfolioItems.length === 0 ? (
          <div className="card">
            <EmptyState icon="mediakit" title="No portfolio items yet" compact />
          </div>
        ) : (
          <div className="grid grid-3">
            {portfolioItems.map((p, i) => (
              <div className="card card-tight" key={i}>
                {p.cover_url ? (
                  <div style={{ position: "relative", width: "100%", height: 120, borderRadius: "var(--radius-sm)", overflow: "hidden" }}>
                    <Image src={p.cover_url} alt="" fill sizes="(max-width: 768px) 100vw, 33vw" style={{ objectFit: "cover" }} />
                  </div>
                ) : (
                  <div className="img-placeholder" style={{ width: "100%", height: 120, borderRadius: "var(--radius-sm)", fontSize: 26, fontWeight: 700 }}>
                    <Icon name="campaigns" size={22} />
                  </div>
                )}
                <div className="mt-12 fw-600 text-sm">{p.campaign_name || p.brand_name}</div>
                <div className="text-xs text-muted">
                  {p.brand_name} · {p.platform || "—"}
                </div>
                {p.result_text && (
                  <div className="text-xs mt-8" style={{ color: "var(--color-success)", fontWeight: 600 }}>
                    {p.result_text}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="mk-section">
        <div className="mk-section-head">
          <div>
            <span>PACKAGES &amp; PRICING</span>
            <h2>Rate card at a glance</h2>
          </div>
        </div>
        <div className="mk-rate-stats">
          <div>
            <span>Posting timeline rate</span>
            <b>{onTimeRate.pct !== null ? `${onTimeRate.pct}%` : "—"}</b>
            <small>{onTimeRate.total > 0 ? `From ${onTimeRate.total} completed deliverable${onTimeRate.total === 1 ? "" : "s"}` : "No completed deliverables yet"}</small>
          </div>
          <div>
            <span>Active packages</span>
            <b>{services.length}</b>
            {membershipPlan !== undefined && <small>Membership: {membershipPlan || "None"}</small>}
          </div>
          <div>
            <span>Active social channels</span>
            <b>{accounts.length}</b>
            <small>{accounts.length > 0 ? accounts.map((a) => a.platform).join(" · ") : "None connected"}</small>
          </div>
        </div>
      </section>

      <section className="mk-section mk-commercial-grid">
        <div>
          <div className="mk-section-head">
            <div>
              <span>RATE CARD</span>
              <h2>Services &amp; pricing</h2>
            </div>
          </div>
          <RateCardSection services={services} country={country} editable={editableServices} inline={editableServices} />
        </div>
        <div>
          <div className="mk-section-head">
            <div>
              <span>BRAND FEEDBACK</span>
              <h2>What partners say</h2>
            </div>
          </div>
          {reviews.length === 0 ? (
            <div className="card">
              <EmptyState icon="star" title="No reviews yet" compact />
            </div>
          ) : (
            <div className="mk-review-stack">
              {reviews.map((r, i) => (
                <BrandReviewCard
                  reviewerName={r.reviewerName}
                  reviewerAvatarUrl={r.reviewerAvatarUrl}
                  rating={r.rating}
                  comment={r.comment}
                  createdAt={r.created_at}
                  key={i}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      <div className="mk-cta">
        <div>
          <span>OPEN FOR COLLABORATIONS</span>
          <h2>Let&apos;s build your next campaign</h2>
          <p>Reach out through BrandGills to start a conversation.</p>
        </div>
        {footerAction}
      </div>
    </>
  );
}
