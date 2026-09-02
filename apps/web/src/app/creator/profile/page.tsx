import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/icons/Icon";
import { EmptyState } from "@/components/ui/EmptyState";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { AudienceInsights } from "@/components/creator/AudienceInsights";
import { ProfileForm } from "./ProfileForm";
import { PortfolioSection } from "./PortfolioSection";
import { ServicesSection } from "./ServicesSection";
import type { CreatorProfile } from "@brandgills/shared";
import { fmtCurrency, fmtNumber, fmtDate, initialsOf } from "@/lib/format";
import { totalFollowers, weightedEngagement, ratingSummary } from "@/lib/creator-stats";
import Link from "next/link";

export default async function CreatorProfilePage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const [
    { data: creatorProfile },
    { data: socialAccounts },
    { data: portfolioItems },
    { data: services },
    { data: reviews },
    { count: collabCount },
  ] = await Promise.all([
    supabase.from("creator_profiles").select("*").eq("profile_id", profile.id).maybeSingle<CreatorProfile>(),
    supabase.from("social_accounts").select("platform, handle, followers, engagement").eq("creator_id", profile.id),
    supabase
      .from("portfolio_items")
      .select("id, brand_name, campaign_name, platform, result_text")
      .eq("creator_id", profile.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("creator_services")
      .select("id, name, price, deliverables, turnaround_days")
      .eq("creator_id", profile.id)
      .order("created_at", { ascending: false }),
    supabase.from("reviews").select("rating, comment, created_at").eq("reviewee_id", profile.id).order("created_at", { ascending: false }),
    supabase.from("collaborations").select("id", { count: "exact", head: true }).eq("creator_id", profile.id),
  ]);

  const name = profile.full_name || profile.username || "Creator";
  const accounts = socialAccounts ?? [];
  const followers = totalFollowers(accounts);
  const engagement = weightedEngagement(accounts);
  const { avg: rating, count: ratingCount } = ratingSummary(reviews ?? []);
  const categories = creatorProfile?.categories ?? [];
  const niche = categories[0] || "Creator";
  const topCities = creatorProfile?.top_cities ?? [];

  const coverStyle = creatorProfile?.cover_url
    ? {
        backgroundImage: `linear-gradient(90deg,rgba(7,7,8,.78),rgba(7,7,8,.28) 52%,rgba(7,7,8,.08)),url('${creatorProfile.cover_url}')`,
      }
    : {
        backgroundImage:
          "radial-gradient(circle at 85% 10%,rgba(201,162,39,.28),transparent 45%),linear-gradient(135deg,#17181a,#0a0a0a)",
      };

  return (
    <div>
      <div className="creator-profile-shell">
        <div className="creator-cover" style={coverStyle}>
          {creatorProfile?.verified && (
            <div className="cover-badge">
              <Icon name="checkCircle" size={12} /> Verified Creator
            </div>
          )}
        </div>
        <div className="creator-profile-main">
          <div className="flex justify-between creator-identity-row">
            <div className="flex gap-16 creator-identity">
              <div className="creator-photo">
                {creatorProfile?.cover_url ? <img src={creatorProfile.cover_url} alt={name} /> : <div className="avatar">{initialsOf(name)}</div>}
              </div>
              <div>
                <div className="flex items-center gap-8">
                  <h2>{name}</h2>
                  {creatorProfile?.verified && <span className="verified-tick">{"✓"}</span>}
                  <span className="badge badge-gold">This is you</span>
                </div>
                <div className="text-sm text-muted">
                  {profile.username ? `@${profile.username}` : ""}
                  {creatorProfile?.location ? ` · ${creatorProfile.location}` : ""}
                </div>
                <div className="flex gap-8 mt-8" style={{ flexWrap: "wrap" }}>
                  {categories.map((c) => (
                    <span className="badge badge-neutral" key={c}>
                      {c}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex gap-10" style={{ alignItems: "flex-start" }}>
              <a href="#edit-settings" className="btn btn-secondary">
                <Icon name="edit" size={15} /> Edit Profile
              </a>
              <Link href="/creator/media-kit" className="btn btn-gold">
                <Icon name="mediakit" size={15} /> Preview Media Kit
              </Link>
            </div>
          </div>
          <div className="creator-stat-strip">
            <div className="creator-stat">
              <div className="text-xs text-muted">Followers</div>
              <div className="fw-600">{fmtNumber(followers)}</div>
            </div>
            <div className="creator-stat">
              <div className="text-xs text-muted">Engagement</div>
              <div className="fw-600">{engagement}%</div>
            </div>
            <div className="creator-stat">
              <div className="text-xs text-muted">Rating</div>
              <div className="fw-600">{ratingCount > 0 ? `${rating} ★ (${ratingCount})` : "No reviews yet"}</div>
            </div>
            <div className="creator-stat">
              <div className="text-xs text-muted">Starting Price</div>
              <div className="fw-600">{creatorProfile?.price_from ? fmtCurrency(creatorProfile.price_from) : "—"}</div>
            </div>
            <div className="creator-stat">
              <div className="text-xs text-muted">Availability</div>
              <div className="fw-600">{creatorProfile?.availability ?? "Available"}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="creator-profile-layout">
        <aside className="profile-section-nav" aria-label="Profile sections">
          <div className="profile-nav-label">Profile</div>
          <a className="profile-nav-link" href="#profile-overview">
            <Icon name="dashboard" size={15} />
            <span>Overview</span>
          </a>
          <a className="profile-nav-link" href="#profile-social">
            <Icon name="social" size={15} />
            <span>Social Accounts</span>
          </a>
          <a className="profile-nav-link" href="#profile-audience">
            <Icon name="reports" size={15} />
            <span>Audience &amp; Analytics</span>
          </a>
          <a className="profile-nav-link" href="#profile-portfolio">
            <Icon name="image" size={15} />
            <span>Portfolio</span>
          </a>
          <a className="profile-nav-link" href="#profile-services">
            <Icon name="wallet" size={15} />
            <span>Services &amp; Pricing</span>
          </a>
          <a className="profile-nav-link" href="#profile-reviews">
            <Icon name="star" size={15} />
            <span>Ratings &amp; Reviews</span>
          </a>
          <Link className="profile-media-kit" href="/creator/media-kit">
            <Icon name="mediakit" size={16} />
            <span>
              <b>Media Kit</b>
              <small>View shareable profile</small>
            </span>
            <Icon name="chevronRight" size={13} />
          </Link>
        </aside>

        <div className="creator-profile-content profile-rich-stack">
          <section className="profile-rich-section" id="profile-overview">
            <div className="profile-section-heading">
              <div>
                <span className="section-kicker">01 · Introduction</span>
                <h2>Overview</h2>
              </div>
              <span className="profile-status-dot">{creatorProfile?.availability ?? "Available"}</span>
            </div>
            <div className="card profile-bio-card">
              <div>
                <div className="card-header">
                  <h3>Creator story</h3>
                </div>
                <p className="profile-lead">{creatorProfile?.bio || "Add a short bio from your profile settings."}</p>
                {creatorProfile?.about && <p className="text-sm text-muted mt-12">{creatorProfile.about}</p>}
              </div>
              <div className="profile-facts">
                <div>
                  <span>Niche</span>
                  <b>{niche}</b>
                </div>
                <div>
                  <span>Based in</span>
                  <b>{creatorProfile?.location || "—"}</b>
                </div>
                <div>
                  <span>Languages</span>
                  <b>{(creatorProfile?.languages ?? []).join(" · ") || "—"}</b>
                </div>
              </div>
            </div>
          </section>

          <section className="profile-rich-section" id="profile-social">
            <div className="profile-section-heading">
              <div>
                <span className="section-kicker">02 · Presence</span>
                <h2>Social Accounts</h2>
              </div>
              <span className="section-note">{accounts.length} connected</span>
            </div>
            {accounts.length === 0 ? (
              <div className="card">
                <EmptyState icon="social" title="No accounts connected" desc="Connect your channels to show reach here." compact />
              </div>
            ) : (
              <div className="grid grid-3 profile-social-grid">
                {accounts.map((a) => (
                  <div className="card social-profile-card" key={a.platform}>
                    <div className="flex justify-between items-center">
                      <PlatformBadge name={a.platform} />
                      <span className="verified-tick">{"✓"}</span>
                    </div>
                    <div className="social-handle">{a.handle || "—"}</div>
                    <div className="social-card-metrics">
                      <div>
                        <b>{fmtNumber(a.followers)}</b>
                        <span>Followers</span>
                      </div>
                      <div>
                        <b>{a.engagement}%</b>
                        <span>Engagement</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="profile-rich-section" id="profile-audience">
            <div className="profile-section-heading">
              <div>
                <span className="section-kicker">03 · Insights</span>
                <h2>Audience &amp; Analytics</h2>
              </div>
            </div>
            <AudienceInsights genderFemalePct={creatorProfile?.gender_female_pct ?? null} ageBands={creatorProfile?.age_bands ?? null} />
            <div className="profile-insight-strip">
              <div>
                <span>Total reach</span>
                <b>{fmtNumber(followers)}</b>
              </div>
              <div>
                <span>Avg. engagement</span>
                <b>{engagement}%</b>
              </div>
              <div>
                <span>Channels</span>
                <b>{accounts.length}</b>
              </div>
              <div>
                <span>Top cities</span>
                <b>{topCities.length ? topCities.slice(0, 2).join(" · ") : "—"}</b>
              </div>
            </div>
          </section>

          <section className="profile-rich-section" id="profile-portfolio">
            <div className="profile-section-heading">
              <div>
                <span className="section-kicker">04 · Selected work</span>
                <h2>Portfolio</h2>
              </div>
              <span className="section-note">Recent brand campaigns</span>
            </div>
            {(portfolioItems ?? []).length === 0 ? (
              <div className="card">
                <EmptyState icon="mediakit" title="No portfolio items yet" desc="Add past collaborations below to build credibility with brands." compact />
              </div>
            ) : (
              <div className="grid grid-3">
                {(portfolioItems ?? []).map((p) => (
                  <div className="card card-tight" key={p.id}>
                    <div
                      className="img-placeholder"
                      style={{ width: "100%", height: 120, borderRadius: "var(--radius-sm)", fontSize: 26, fontWeight: 700 }}
                    >
                      {initialsOf(p.brand_name)}
                    </div>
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

          <section className="profile-rich-section" id="profile-services">
            <div className="profile-section-heading">
              <div>
                <span className="section-kicker">05 · Work together</span>
                <h2>Services &amp; Pricing</h2>
              </div>
              <span className="section-note">
                {creatorProfile?.price_from ? `Starting at ${fmtCurrency(creatorProfile.price_from)}` : "No starting price set"}
              </span>
            </div>
            {(services ?? []).length === 0 ? (
              <div className="card">
                <EmptyState icon="wallet" title="No service packages yet" desc="Add pricing below for reels, posts, videos or custom work." compact />
              </div>
            ) : (
              <div className="grid grid-2 gap-16">
                {(services ?? []).map((s) => (
                  <div className="card service-profile-card" key={s.id}>
                    <div className="service-icon">
                      <Icon name="star" size={16} />
                    </div>
                    <div>
                      <h3>{s.name}</h3>
                      <p>{s.deliverables || "—"}</p>
                      {s.turnaround_days && <span>{s.turnaround_days} day turnaround</span>}
                    </div>
                    <b>{fmtCurrency(s.price)}</b>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="profile-rich-section" id="profile-reviews">
            <div className="profile-section-heading">
              <div>
                <span className="section-kicker">06 · Brand trust</span>
                <h2>Ratings &amp; Reviews</h2>
              </div>
              {ratingCount > 0 && (
                <div className="profile-rating-summary">
                  <b>{rating}</b> ★ <span>{ratingCount} reviews</span>
                </div>
              )}
            </div>
            {(reviews ?? []).length === 0 ? (
              <div className="card">
                <EmptyState icon="star" title="No reviews yet" desc="Reviews appear here after your first completed collaboration." compact />
              </div>
            ) : (
              <div className="grid grid-2 gap-16">
                {(reviews ?? []).map((r, i) => (
                  <div className="card review-profile-card" key={i}>
                    <div className="flex justify-between">
                      <b>{r.rating} ★</b>
                      <span>{fmtDate(r.created_at)}</span>
                    </div>
                    {r.comment && <p>&ldquo;{r.comment}&rdquo;</p>}
                  </div>
                ))}
              </div>
            )}
            {!!collabCount && (
              <div className="profile-collab-note">
                <Icon name="collab" size={16} />
                <b>
                  {collabCount} collaboration{collabCount === 1 ? "" : "s"}
                </b>
                <span>Across your time on BrandGills.</span>
              </div>
            )}
          </section>

          <section className="profile-rich-section" id="edit-settings">
            <div className="profile-section-heading">
              <div>
                <span className="section-kicker">Settings</span>
                <h2>Edit Profile</h2>
              </div>
              <span className="section-note">Only you can see this section</span>
            </div>
            <div className="card">
              <ProfileForm creatorProfile={creatorProfile ?? null} />
            </div>
            <PortfolioSection items={portfolioItems ?? []} />
            <ServicesSection items={services ?? []} />
          </section>
        </div>
      </div>
    </div>
  );
}
