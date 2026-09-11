import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { MediaKitActions } from "@/components/creator/MediaKitActions";
import { MediaKitContent } from "@/components/creator/MediaKitContent";
import { getReviewsWithReviewers, getOnTimePostingRate } from "@/lib/media-kit-data";
import type { CreatorProfile, CreatorService } from "@brandgills/shared";
import Link from "next/link";

export default async function CreatorMediaKitPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const [{ data: creatorProfile }, { data: socialAccounts }, { data: portfolioItems }, { data: services }, reviews, onTimeRate] =
    await Promise.all([
      supabase.from("creator_profiles").select("*").eq("profile_id", profile.id).maybeSingle<CreatorProfile>(),
      supabase.from("social_accounts").select("platform, handle, followers, engagement, last_synced_at").eq("creator_id", profile.id),
      supabase
        .from("portfolio_items")
        .select("brand_name, campaign_name, platform, result_text")
        .eq("creator_id", profile.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("creator_services")
        .select("id, name, price, deliverables, turnaround_days, category, platforms, equipment, gear_specs, addon_label, addon_price")
        .eq("creator_id", profile.id),
      getReviewsWithReviewers(profile.id),
      getOnTimePostingRate(profile.id),
    ]);

  const name = profile.full_name || profile.username || "Creator";

  return (
    <div className="media-kit-rich">
      <PageHeader title="Media Kit" sub="A shareable, presentation-ready summary of your reach and rate card." actions={<MediaKitActions />} />
      <MediaKitContent
        data={{
          name,
          creatorProfile: creatorProfile ?? null,
          socialAccounts: socialAccounts ?? [],
          portfolioItems: portfolioItems ?? [],
          services: (services ?? []) as CreatorService[],
          reviews,
          onTimeRate,
          membershipPlan: profile.membership_plan,
        }}
        footerAction={
          <Link prefetch={false} href="/creator/chat" className="btn btn-gold">
            <Icon name="chat" size={15} /> Start a conversation
          </Link>
        }
      />
      <div className="auth-footer" style={{ marginTop: 24 }}>
        <Link prefetch={false} href="/creator/profile">
          &larr; Back to profile
        </Link>
      </div>
    </div>
  );
}
