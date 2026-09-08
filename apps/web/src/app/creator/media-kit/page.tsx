import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { AudienceInsights } from "@/components/creator/AudienceInsights";
import { MediaKitActions } from "@/components/creator/MediaKitActions";
import { fmtCurrency, fmtNumber, initialsOf } from "@/lib/format";
import { totalFollowers, weightedEngagement, ratingSummary } from "@/lib/creator-stats";
import type { CreatorProfile } from "@brandgills/shared";
import Link from "next/link";

export default async function CreatorMediaKitPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const [{ data: creatorProfile }, { data: socialAccounts }, { data: portfolioItems }, { data: services }, { data: reviews }] =
    await Promise.all([
      supabase.from("creator_profiles").select("*").eq("profile_id", profile.id).maybeSingle<CreatorProfile>(),
      supabase.from("social_accounts").select("platform, handle, followers, engagement, last_synced_at").eq("creator_id", profile.id),
      supabase
        .from("portfolio_items")
        .select("brand_name, campaign_name, platform, result_text")
        .eq("creator_id", profile.id)
        .order("created_at", { ascending: false }),
      supabase.from("creator_services").select("name, price, deliverables, turnaround_days").eq("creator_id", profile.id),
      supabase.from("reviews").select("rating, comment").eq("reviewee_id", profile.id).order("created_at", { ascending: false }),
    ]);

  const name = profile.full_name || profile.username || "Creator";
  const accounts = socialAccounts ?? [];
  const followers = totalFollowers(accounts);
  const engagement = weightedEngagement(accounts);
  const { avg: rating, count: ratingCount } = ratingSummary(reviews ?? []);
  const categories = creatorProfile?.categories ?? [];
  const niche = categories[0] || "Creator";
  const location = creatorProfile?.location;

  const heroStyle = creatorProfile?.cover_url
    ? {
        backgroundImage: `linear-gradient(90deg,rgba(7,7,8,.6),rgba(7,7,8,.32) 55%,rgba(7,7,8,.08)),url('${creatorProfile.cover_url}')`,
      }
    : {
        backgroundImage:
          "radial-gradient(circle at 80% 10%,rgba(201,162,39,.22),transparent 40%),linear-gradient(135deg,#17181a,#0a0a0a)",
      };

  return (
    <div className="media-kit-rich">
      <PageHeader
        title="Media Kit"
        sub="A shareable, presentation-ready summary of your reach and rate card."
        actions={<MediaKitActions />}
      />

      <div className="media-kit-hero mb-16" style={heroStyle}>
        <div className="mk-eyebrow">OFFICIAL CREATOR MEDIA KIT · {new Date().getFullYear()}</div>
        <div className="flex items-center gap-16">
          <div className="creator-photo mk-photo">
            {creatorProfile?.avatar_url ? (
              <img src={creatorProfile.avatar_url} alt={name} />
            ) : (
              <div className="avatar">{initialsOf(name)}</div>
            )}
          </div>
          <div>
            <h2 style={{ color: "#fff", fontSize: 22 }}>
              {name} {creatorProfile?.verified && <span className="verified-tick">{"✓"}</span>}
            </h2>
            <div style={{ color: "#C9C9C5" }}>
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

      <div className="mk-proof-strip">
        <div>
          <span>Total community</span>
          <b>{fmtNumber(followers)}</b>
          <small>Across {accounts.length} verified channel{accounts.length === 1 ? "" : "s"}</small>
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
          <b>{creatorProfile?.price_from ? fmtCurrency(creatorProfile.price_from) : "—"}</b>
          <small>Flexible campaign bundles</small>
        </div>
      </div>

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
              <p style={{ marginTop: 16 }}>
                Reach trend over time will appear here once your accounts have synced for a few months.
              </p>
            ) : (
              <EmptyState icon="social" title="Connect your channels" desc="Sync your social accounts to power this section." compact />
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

      <section className="mk-section">
        <div className="mk-section-head">
          <div>
            <span>BRAND EXPERIENCE</span>
            <h2>Selected campaign outcomes</h2>
          </div>
          <p>Recent work with measurable content results.</p>
        </div>
        {(portfolioItems ?? []).length === 0 ? (
          <div className="card">
            <EmptyState icon="mediakit" title="No portfolio items yet" desc="Add past collaborations from your profile page." compact />
          </div>
        ) : (
          <div className="grid grid-3">
            {(portfolioItems ?? []).map((p, i) => (
              <div className="card card-tight" key={i}>
                <div className="img-placeholder" style={{ width: "100%", height: 120, borderRadius: "var(--radius-sm)", fontSize: 26, fontWeight: 700 }}>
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

      <section className="mk-section mk-commercial-grid">
        <div>
          <div className="mk-section-head">
            <div>
              <span>RATE CARD</span>
              <h2>Services &amp; pricing</h2>
            </div>
          </div>
          {(services ?? []).length === 0 ? (
            <div className="card">
              <EmptyState icon="wallet" title="No packages listed" desc="Add pricing from your profile page." compact />
            </div>
          ) : (
            <div className="grid grid-2 gap-16">
              {(services ?? []).map((s) => (
                <div className="card service-profile-card" key={s.name}>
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
        </div>
        <div>
          <div className="mk-section-head">
            <div>
              <span>BRAND FEEDBACK</span>
              <h2>What partners say</h2>
            </div>
          </div>
          {(reviews ?? []).length === 0 ? (
            <div className="card">
              <EmptyState icon="star" title="No reviews yet" compact />
            </div>
          ) : (
            <div className="mk-review-stack">
              {(reviews ?? []).map((r, i) => (
                <div className="card review-profile-card" key={i}>
                  <div className="flex justify-between">
                    <b>{r.rating} ★</b>
                  </div>
                  {r.comment && <p>&ldquo;{r.comment}&rdquo;</p>}
                </div>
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
        <Link href="/creator/chat" className="btn btn-gold" prefetch={false}>
          <Icon name="chat" size={15} /> Start a conversation
        </Link>
      </div>

      <div className="auth-footer" style={{ marginTop: 24 }}>
        <Link href="/creator/profile" prefetch={false}>&larr; Back to profile</Link>
      </div>
    </div>
  );
}
