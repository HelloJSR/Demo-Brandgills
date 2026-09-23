import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { CreateCampaignForm } from "@/components/campaigns/CreateCampaignForm";
import { currencyForCountry } from "@/lib/currency";
import { getDiscoverableCreators } from "@/lib/discovery-data";
import { getPlatformSettings } from "@/lib/platform-settings";
import { accessCost } from "@brandgills/shared";

export default async function NewCampaignPage() {
  const profile = await getCurrentProfile();
  const currency = currencyForCountry(profile.country);
  const supabase = await createClient();
  const [creators, { data: brandProfile }, settings] = await Promise.all([
    getDiscoverableCreators(profile.id),
    supabase.from("brand_profiles").select("website, logo_url").eq("profile_id", profile.id).maybeSingle(),
    getPlatformSettings(),
  ]);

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
      <CreateCampaignForm
        currencySymbol={currency.symbol}
        creators={creators}
        availableCredits={profile.credits ?? 0}
        unlockCost={accessCost(settings.access.creator_profile)}
        brandName={profile.business_name || profile.full_name || "Your Brand"}
        brandWebsite={brandProfile?.website ?? null}
        brandLogoUrl={brandProfile?.logo_url ?? null}
      />
    </div>
  );
}
