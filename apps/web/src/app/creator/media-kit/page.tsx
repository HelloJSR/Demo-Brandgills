import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { MediaKitActions } from "@/components/creator/MediaKitActions";
import { MediaKitContent } from "@/components/creator/MediaKitContent";
import { getReviewsWithReviewers, getOnTimePostingRate } from "@/lib/media-kit-data";
import { totalFollowers, weightedEngagement, ratingSummary } from "@/lib/creator-stats";
import type { CreatorProfile, CreatorService } from "@brandgills/shared";
import Link from "next/link";
import { CopyLinkButton } from "@/components/ui/CopyLinkButton";
import { kitSlug } from "@/lib/media-kit-link";
import { getInfluencerScore } from "@/lib/influencer-score";
import { InfluencerScoreCard } from "@/components/creator/InfluencerScoreCard";

export default async function CreatorMediaKitPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const [{ data: creatorProfile }, { data: socialAccounts }, { data: portfolioItems }, { data: services }, reviews, onTimeRate, { data: userData }] =
    await Promise.all([
      supabase.from("creator_profiles").select("*").eq("profile_id", profile.id).maybeSingle<CreatorProfile>(),
      supabase.from("social_accounts").select("platform, handle, followers, engagement, last_synced_at").eq("creator_id", profile.id),
      supabase
        .from("portfolio_items")
        .select("brand_name, campaign_name, platform, result_text, cover_url")
        .eq("creator_id", profile.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("creator_services")
        .select("id, name, price, description, deliverables, turnaround_days, category, platforms, equipment, gear_specs, addon_label, addon_price")
        .eq("creator_id", profile.id),
      getReviewsWithReviewers(profile.id),
      getOnTimePostingRate(profile.id),
      supabase.auth.getUser(),
    ]);

  const name = profile.full_name || profile.username || "Creator";
  const slug = kitSlug(profile.username);
  const accounts = socialAccounts ?? [];
  const services_ = (services ?? []) as CreatorService[];
  const { avg: avgRating, count: ratingCount } = ratingSummary(reviews);

  return (
    <div className="media-kit-rich">
      <PageHeader
        title="Media Kit"
        sub="A shareable, presentation-ready summary of your reach and rate card."
      />
      <MediaKitContent
        heroActions={
          <MediaKitActions
            sharePath={slug && creatorProfile?.is_public !== false ? `/kit/${slug}` : null}
            pdfData={{
              name,
              avatarUrl: creatorProfile?.avatar_url ?? null,
              verified: creatorProfile?.verified ?? false,
              handle: profile.username,
              location: creatorProfile?.location ?? null,
              bio: creatorProfile?.bio ?? null,
              phone: profile.mobile,
              email: userData.user?.email ?? null,
              country: profile.country,
              availability: creatorProfile?.availability ?? "Available",
              priceFrom: creatorProfile?.price_from ?? null,
              categories: creatorProfile?.categories ?? [],
              languages: creatorProfile?.languages ?? [],
              topCities: creatorProfile?.top_cities ?? [],
              totalFollowers: totalFollowers(accounts),
              onTimeRate,
              engagementPct: weightedEngagement(accounts),
              avgRating,
              ratingCount,
              socialAccounts: accounts,
              services: services_,
              portfolioItems: portfolioItems ?? [],
              reviews,
            }}
          />
        }
        afterHero={
          <>
            <div className="kit-share">
              <span className="kit-share-ic">
                <Icon name="link" size={16} />
              </span>
              <div className="kit-share-text">
                <b>Your public media kit</b>
                {!slug ? (
                  <span>Set a username (letters, numbers, dots) on your profile to get a shareable link.</span>
                ) : creatorProfile?.is_public === false ? (
                  <span>Your profile is private, so the public link is switched off.</span>
                ) : (
                  <span>
                    Share it with any brand — no login needed: <code>/kit/{slug}</code>
                  </span>
                )}
              </div>
              {slug && creatorProfile?.is_public !== false ? (
                <div className="kit-share-actions">
                  <CopyLinkButton path={`/kit/${slug}`} label="Copy link" className="btn btn-gold btn-sm" />
                  <a href={`/kit/${slug}`} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                    <Icon name="external" size={13} /> Open
                  </a>
                </div>
              ) : (
                <Link href="/creator/profile/edit" className="btn btn-secondary btn-sm">
                  Edit profile
                </Link>
              )}
            </div>
            <InfluencerScoreCard data={await getInfluencerScore(profile.id)} compact publicView />
          </>
        }
        country={profile.country}
        editableServices
        data={{
          name,
          creatorProfile: creatorProfile ?? null,
          socialAccounts: accounts,
          portfolioItems: portfolioItems ?? [],
          services: services_,
          reviews,
          onTimeRate,
          membershipPlan: profile.membership_plan,
        }}
        footerAction={
          <Link href="/creator/chat" className="btn btn-gold">
            <Icon name="chat" size={15} /> Start a conversation
          </Link>
        }
      />
      <div className="auth-footer" style={{ marginTop: 24 }}>
        <Link href="/creator/profile">
          &larr; Back to profile
        </Link>
      </div>
    </div>
  );
}
