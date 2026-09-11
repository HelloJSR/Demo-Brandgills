import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { CreateCampaignForm } from "@/components/campaigns/CreateCampaignForm";
import { currencyForCountry } from "@/lib/currency";

export default async function NewCampaignPage() {
  const profile = await getCurrentProfile();
  const currency = currencyForCountry(profile.country);

  return (
    <div className="form-page-centered">
      <div className="breadcrumb">
        <Link prefetch={false} className="bc-link" href="/brand/campaigns">
          Campaign Briefs
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Create New Campaign Brief</span>
      </div>
      <PageHeader
        title="Create New Campaign Brief"
        sub="Post campaign requirements for creators — budget, slots, platforms and deadlines."
        actions={
          <Link prefetch={false} href="/brand/campaigns" className="btn btn-secondary">
            <Icon name="close" size={15} /> Cancel
          </Link>
        }
      />
      <CreateCampaignForm currencySymbol={currency.symbol} />
    </div>
  );
}
