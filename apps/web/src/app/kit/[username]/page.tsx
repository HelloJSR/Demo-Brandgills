import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { PublicShell } from "@/components/public/PublicShell";
import { MediaKitContent } from "@/components/creator/MediaKitContent";
import { Icon } from "@/components/icons/Icon";
import { getReviewsWithReviewers, getOnTimePostingRate } from "@/lib/media-kit-data";
import { kitSlug } from "@/lib/media-kit-link";
import { isCreatorHiddenFromBrands } from "@/lib/creator-visibility";
import { getInfluencerScore } from "@/lib/influencer-score";
import { InfluencerScoreCard } from "@/components/creator/InfluencerScoreCard";
import type { CreatorProfile, CreatorService } from "@brandgills/shared";

// Public media kit — the link a creator shares with brands outside
// BrandGills. Signed-out friendly; only creators whose profile is public
// are shown, and private contact details (phone, e-mail) are never included.

async function getCreator(username: string) {
  const slug = kitSlug(decodeURIComponent(username));
  if (!slug) return null;
  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("id, full_name, username, country, status, account_type")
    .or(`username.eq.${slug},username.eq.@${slug}`)
    .eq("account_type", "creator")
    .maybeSingle();
  if (!profile || profile.status !== "active") return null;
  // Not shown until BrandGills has verified the creator.
  if (await isCreatorHiddenFromBrands(profile.id)) return null;
  const { data: creatorProfile } = await admin.from("creator_profiles").select("*").eq("profile_id", profile.id).maybeSingle<CreatorProfile>();
  if (!creatorProfile || creatorProfile.is_public === false) return null;
  return { profile, creatorProfile };
}

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params;
  const found = await getCreator(username);
  if (!found) return { title: "Media kit · BrandGills" };
  const name = found.profile.full_name || found.profile.username;
  return {
    title: `${name} — Media kit · BrandGills`,
    description: found.creatorProfile.bio ?? `${name}'s reach, audience and rate card on BrandGills.`,
    openGraph: found.creatorProfile.avatar_url ? { images: [found.creatorProfile.avatar_url] } : undefined,
  };
}

export default async function PublicMediaKitPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const found = await getCreator(username);
  if (!found) notFound();
  const { profile, creatorProfile } = found;
  const admin = createAdminClient();

  const [{ data: socialAccounts }, { data: portfolioItems }, { data: services }, reviews, onTimeRate, score] = await Promise.all([
    admin.from("social_accounts").select("platform, handle, followers, engagement, last_synced_at").eq("creator_id", profile.id),
    admin.from("portfolio_items").select("brand_name, campaign_name, platform, result_text, cover_url").eq("creator_id", profile.id).order("created_at", { ascending: false }),
    admin
      .from("creator_services")
      .select("id, name, price, description, deliverables, turnaround_days, category, platforms, equipment, gear_specs, addon_label, addon_price")
      .eq("creator_id", profile.id),
    getReviewsWithReviewers(profile.id, true),
    getOnTimePostingRate(profile.id, true),
    getInfluencerScore(profile.id),
  ]);

  const name = profile.full_name || profile.username || "Creator";

  return (
    <PublicShell>
      <div className="media-kit-rich public-kit">
        <MediaKitContent
          afterHero={<InfluencerScoreCard data={score} compact publicView />}
          country={profile.country}
          data={{
            name,
            creatorProfile,
            socialAccounts: socialAccounts ?? [],
            portfolioItems: portfolioItems ?? [],
            services: (services ?? []) as CreatorService[],
            reviews,
            onTimeRate,
          }}
          footerAction={
            <Link href="/register" className="btn btn-gold">
              <Icon name="collab" size={15} /> Work with {name.split(" ")[0]} on BrandGills
            </Link>
          }
        />
        <p className="public-kit-note">
          Stats are from {name.split(" ")[0]}&apos;s connected accounts on BrandGills. Brands can invite, agree terms and pay securely through the platform on the
          platform.
        </p>
      </div>
    </PublicShell>
  );
}
