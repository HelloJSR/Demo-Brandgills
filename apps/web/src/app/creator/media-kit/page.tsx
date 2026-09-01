import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { fmtCurrency, initialsOf } from "@/lib/format";
import type { CreatorProfile } from "@brandgills/shared";
import Link from "next/link";

export default async function CreatorMediaKitPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const [{ data: creatorProfile }, { data: socialAccounts }, { data: portfolioItems }, { data: services }, { data: reviews }] =
    await Promise.all([
      supabase.from("creator_profiles").select("*").eq("profile_id", profile.id).maybeSingle<CreatorProfile>(),
      supabase.from("social_accounts").select("platform, handle, followers, engagement").eq("creator_id", profile.id),
      supabase
        .from("portfolio_items")
        .select("brand_name, campaign_name, platform, result_text")
        .eq("creator_id", profile.id)
        .order("created_at", { ascending: false }),
      supabase.from("creator_services").select("name, price, deliverables").eq("creator_id", profile.id),
      supabase.from("reviews").select("rating").eq("reviewee_id", profile.id),
    ]);

  const name = profile.full_name || profile.username || "Creator";
  const ratingCount = reviews?.length ?? 0;
  const avgRating = ratingCount > 0 ? (reviews ?? []).reduce((s, r) => s + Number(r.rating), 0) / ratingCount : 0;
  const totalFollowers = (socialAccounts ?? []).reduce((s, a) => s + a.followers, 0);

  return (
    <div>
      <PageHeader title="Media Kit" sub="A shareable snapshot of your profile, reach and pricing." />

      <div className="card mb-16">
        <div className="flex items-center gap-16">
          <div className="avatar sz-64">{initialsOf(name)}</div>
          <div>
            <h2 style={{ marginBottom: 2 }}>
              {name} {creatorProfile?.verified && <span className="verified-tick">{"✓"}</span>}
            </h2>
            <div className="text-sm text-muted">{creatorProfile?.bio || "No bio added yet."}</div>
            <div className="flex gap-8 mt-8" style={{ flexWrap: "wrap" }}>
              {(creatorProfile?.categories ?? []).map((c) => (
                <span className="chip" key={c}>
                  {c}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-4 mb-16">
        <div className="metric-card">
          <div className="m-title">
            <Icon name="social" size={15} />
            <span className="m-label">Total Reach</span>
          </div>
          <div className="m-value mt-8">{totalFollowers.toLocaleString("en-IN")}</div>
        </div>
        <div className="metric-card">
          <div className="m-title">
            <Icon name="star" size={15} />
            <span className="m-label">Rating</span>
          </div>
          <div className="m-value mt-8">{ratingCount > 0 ? avgRating.toFixed(1) : "—"}</div>
        </div>
        <div className="metric-card">
          <div className="m-title">
            <Icon name="mediakit" size={15} />
            <span className="m-label">Portfolio Items</span>
          </div>
          <div className="m-value mt-8">{portfolioItems?.length ?? 0}</div>
        </div>
        <div className="metric-card">
          <div className="m-title">
            <Icon name="wallet" size={15} />
            <span className="m-label">Starting Price</span>
          </div>
          <div className="m-value mt-8">{creatorProfile?.price_from ? fmtCurrency(creatorProfile.price_from) : "—"}</div>
        </div>
      </div>

      <div className="grid grid-2 mb-16">
        <div className="card">
          <div className="card-header">
            <h3>Social Channels</h3>
          </div>
          {(socialAccounts ?? []).length === 0 ? (
            <EmptyState icon="social" title="No accounts connected" desc="Connect social accounts to show reach here." compact />
          ) : (
            (socialAccounts ?? []).map((a) => (
              <div className="flex justify-between mb-8" key={a.platform}>
                <span className="text-sm">{a.platform}</span>
                <span className="text-sm fw-600">
                  {a.followers.toLocaleString("en-IN")} · {a.engagement}%
                </span>
              </div>
            ))
          )}
        </div>
        <div className="card">
          <div className="card-header">
            <h3>Service Packages</h3>
          </div>
          {(services ?? []).length === 0 ? (
            <EmptyState icon="wallet" title="No packages listed" desc="Add pricing on your profile page." compact />
          ) : (
            (services ?? []).map((s) => (
              <div className="flex justify-between mb-8" key={s.name}>
                <span className="text-sm">{s.name}</span>
                <span className="text-sm fw-600">{fmtCurrency(s.price)}</span>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3>Portfolio</h3>
        </div>
        {(portfolioItems ?? []).length === 0 ? (
          <EmptyState icon="mediakit" title="No portfolio items yet" desc="Add past collaborations from your profile page." compact />
        ) : (
          <div className="grid grid-3">
            {(portfolioItems ?? []).map((p, i) => (
              <div className="card card-tight" key={i}>
                <div className="fw-600">{p.brand_name}</div>
                <div className="text-xs text-muted mt-8">{p.campaign_name || p.platform || ""}</div>
                {p.result_text && <div className="text-xs mt-8">{p.result_text}</div>}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="auth-footer" style={{ marginTop: 24 }}>
        <Link href="/creator/profile">&larr; Back to edit profile</Link>
      </div>
    </div>
  );
}
