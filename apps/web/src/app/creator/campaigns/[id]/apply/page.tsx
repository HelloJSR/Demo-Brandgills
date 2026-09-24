import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCampaignDetailForCreator } from "@/lib/creator-campaigns-data";
import { getAccessRule } from "@/lib/access";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { ApplyCampaignForm } from "@/components/campaigns/ApplyCampaignForm";
import { currencyForCountry, fmtCurrencyLocalized } from "@/lib/currency";
import { accessCost } from "@brandgills/shared";

export default async function ApplyCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const item = await getCampaignDetailForCreator(id, profile.id);
  if (!item) notFound();
  // Access Control: the brand has to be unlocked first — the unlock button
  // lives on the campaign page.
  if (item.brandLocked) redirect(`/creator/campaigns/${id}`);

  const campaign = item.campaign;
  const payoutPerCreator = campaign.budget ? Math.round(Number(campaign.budget) / Math.max(1, campaign.creator_slots)) : null;
  const currency = currencyForCountry(profile.country);
  const applyFee = accessCost(await getAccessRule("campaign_apply"));

  return (
    <div className="form-page-centered">
      <div className="breadcrumb">
        <Link className="bc-link" href="/creator/campaigns">
          Find Collaborations
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Apply</span>
      </div>
      <PageHeader
        title={campaign.title}
        sub={`Apply to ${item.brandName}'s collaboration brief — ${fmtCurrencyLocalized(payoutPerCreator, profile.country)} per creator.`}
        actions={
          <Link href="/creator/campaigns" className="btn btn-secondary">
            <Icon name="close" size={15} /> Cancel
          </Link>
        }
      />
      {applyFee > 0 && (
        <div className="alert-banner warning mb-16">
          <Icon name="info" size={14} />
          <span>
            Submitting this application uses <b>{applyFee} credits</b> (you have {profile.credits ?? 0}).
          </span>
        </div>
      )}
      <ApplyCampaignForm campaignId={campaign.id} currencySymbol={currency.symbol} />
    </div>
  );
}
