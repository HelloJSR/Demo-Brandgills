import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCampaignById } from "@/lib/application-data";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { ApplyCampaignForm } from "@/components/campaigns/ApplyCampaignForm";
import { currencyForCountry, fmtCurrencyLocalized } from "@/lib/currency";

export default async function ApplyCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const campaign = await getCampaignById(id);
  if (!campaign) notFound();

  const brandById = await getPublicProfilesByIds([campaign.brand_id]);
  const brand = brandById.get(campaign.brand_id);
  const brandName = brand?.business_name || brand?.full_name || "This brand";
  const payoutPerCreator = campaign.budget ? Math.round(Number(campaign.budget) / Math.max(1, campaign.creator_slots)) : null;
  const currency = currencyForCountry(profile.country);

  return (
    <div className="form-page-centered">
      <div className="breadcrumb">
        <Link prefetch={false} className="bc-link" href="/creator/campaigns">
          Campaigns
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Apply</span>
      </div>
      <PageHeader
        title={campaign.title}
        sub={`Apply to ${brandName}'s campaign brief — ${fmtCurrencyLocalized(payoutPerCreator, profile.country)} per creator.`}
        actions={
          <Link prefetch={false} href="/creator/campaigns" className="btn btn-secondary">
            <Icon name="close" size={15} /> Cancel
          </Link>
        }
      />
      <ApplyCampaignForm campaignId={campaign.id} currencySymbol={currency.symbol} />
    </div>
  );
}
