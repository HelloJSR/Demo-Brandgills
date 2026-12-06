import Link from "next/link";
import { getNicheNames } from "@/lib/niches";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { CreateCampaignForm, type CampaignPrefill } from "@/components/campaigns/CreateCampaignForm";
import { getBrandCampaignById } from "@/lib/campaign-data";
import { inrToLocal } from "@/lib/currency";
import { currencyForCountry } from "@/lib/currency";
import { getDiscoverableCreators } from "@/lib/discovery-data";
import { brandFeePctFor, getPlatformSettings } from "@/lib/platform-settings";
import { getFeatureConfig } from "@/lib/features";
import { getAccessRule } from "@/lib/access";
import { accessCost } from "@brandgills/shared";
import { brandNeedsMembership } from "@/lib/brand-membership";
import { MembershipRequired } from "@/components/brand/MembershipRequired";
import { planUsage } from "@/lib/plan-limits";
import { orgLabel } from "@/lib/portal";
import { followerTierBands } from "@/lib/follower-tiers";
import { getFollowerTiers } from "@/lib/follower-tiers-server";

export default async function NewCampaignPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  const profile = await getCurrentProfile();
  // A brand needs one of the admin's membership plans before it can post a campaign.
  if (brandNeedsMembership(profile)) {
    return (
      <div className="form-page-centered">
        <PageHeader
          title="Create New Campaign Brief"
          sub="Post campaign requirements for creators — budget, slots, platforms and deadlines."
          actions={
            <Link href="/brand/campaigns" className="btn btn-secondary">
              <Icon name="close" size={15} /> Cancel
            </Link>
          }
        />
        <MembershipRequired profile={profile} />
      </div>
    );
  }
  const currency = currencyForCountry(profile.country);
  const campaignUsage = (await planUsage(profile.id)).find((u) => u.key === "brand.campaign_create");
  const supabase = await createClient();
  const [creators, { data: brandProfile }, settings, source] = await Promise.all([
    getDiscoverableCreators(profile.id),
    supabase.from("brand_profiles").select("website, logo_url").eq("profile_id", profile.id).maybeSingle(),
    getPlatformSettings(),
    // Duplicating is blocked when Access Control turns it off.
    from && (await getFeatureConfig("brand.campaign_duplicate", profile.id)).mode !== "off" ? getBrandCampaignById(profile.id, from) : Promise.resolve(null),
  ]);
  // "Duplicate": start from an existing campaign's brief (new dates, budget re-locked on publish).
  const prefill: CampaignPrefill | null = source
    ? {
        title: `${source.title} (copy)`,
        description: source.description ?? "",
        category: source.category ?? "",
        location: source.location ?? "",
        followerTier: source.follower_tier ?? "",
        campaignType: source.campaign_type,
        visibility: source.visibility,
        budget: source.campaign_type === "paid" && source.budget ? String(Math.round(inrToLocal(Number(source.budget), profile.country))) : "",
        barterOffer: (source.eligibility as { barter_offer?: string } | null)?.barter_offer ?? "",
        slots: String(source.creator_slots ?? 1),
        platforms: source.platforms ?? [],
        formats: source.deliverables ?? [],
        executionMode: source.execution_mode ?? "",
        coverUrl: source.cover_url,
        languages: source.eligibility.languages ?? [],
        minEngagement: source.eligibility.min_engagement != null ? String(source.eligibility.min_engagement) : "",
        minFollowers: source.eligibility.min_followers != null ? String(source.eligibility.min_followers) : "",
        maxFollowers: source.eligibility.max_followers != null ? String(source.eligibility.max_followers) : "",
        audienceMinFemale: source.eligibility.audience_min_female_pct != null ? String(source.eligibility.audience_min_female_pct) : "",
        audienceAgeBands: source.eligibility.audience_age_bands ?? [],
        audienceLocations: source.eligibility.audience_locations ?? [],
        deadlineRule: source.eligibility.deadline_rule,
      }
    : null;

  return (
    <div>
      <div className="breadcrumb">
        <Link className="bc-link" href="/brand/campaigns">
          Campaign Briefs
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Create New Campaign Brief</span>
      </div>
      <PageHeader
        title="Create New Campaign Brief"
        sub="Post campaign requirements for creators — budget, slots, platforms and deadlines."
        actions={
          <Link href="/brand/campaigns" className="btn btn-secondary">
            <Icon name="close" size={15} /> Cancel
          </Link>
        }
      />
      {campaignUsage && (
        <p className="text-sm text-muted" style={{ marginBottom: 12 }}>
          Your plan: <b>{campaignUsage.used.toLocaleString("en-IN")}</b> of <b>{campaignUsage.limit.toLocaleString("en-IN")}</b> campaigns used this membership period.
        </p>
      )}
      <CreateCampaignForm
        niches={await getNicheNames()}
        prefill={prefill}
        currencySymbol={currency.symbol}
        creators={creators}
        availableCredits={profile.credits ?? 0}
        unlockCost={accessCost(await getAccessRule("creator_profile", profile.id))}
        brandCountry={profile.country}
        brandFeePct={brandFeePctFor(await getPlatformSettings(), profile)}
        // Switched-off tiers drop out, except the one a duplicated campaign already uses.
        followerTiers={followerTierBands(await getFollowerTiers())
          .filter((t) => t.active || t.value === prefill?.followerTier)
          .map((t) => ({ value: t.value, label: t.label }))}
        brandName={profile.business_name || profile.full_name || `Your ${orgLabel(profile)}`}
        brandWebsite={brandProfile?.website ?? null}
        brandLogoUrl={brandProfile?.logo_url ?? null}
      />
    </div>
  );
}
