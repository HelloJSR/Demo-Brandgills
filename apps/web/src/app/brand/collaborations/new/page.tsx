import Link from "next/link";
import { redirect } from "next/navigation";
import { getAccessRule } from "@/lib/access";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { InviteCreatorForm } from "@/components/collaboration/InviteCreatorForm";
import { getPlatformSettings } from "@/lib/platform-settings";
import { accessCost } from "@brandgills/shared";
import { currencyForCountry } from "@/lib/currency";
import { getOfferTarget } from "@/lib/discovery-data";

export default async function InviteCreatorPage({ searchParams }: { searchParams: Promise<{ creator?: string; to?: string }> }) {
  const profile = await getCurrentProfile();
  const { creator, to } = await searchParams;
  // Send Offer on a creator's card: reach them by id, their username stays hidden until the offer goes out.
  const target = to ? await getOfferTarget(profile.id, to) : null;
  // Offers start from a creator in Find Creators; there is no blank invite form any more.
  if (!target && !creator) redirect("/brand/discovery");
  const settings = await getPlatformSettings();

  return (
    <div className="form-page-wide">
      <div className="breadcrumb">
        <Link className="bc-link" href="/brand/discovery">
          Find Creators
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Send Offer</span>
      </div>
      <PageHeader
        title="Send Offer"
        sub="The creator can accept, decline or send a counter offer."
        actions={
          <Link href="/brand/discovery" className="btn btn-secondary">
            <Icon name="close" size={15} /> Cancel
          </Link>
        }
      />
      <InviteCreatorForm availableCredits={profile.credits ?? 0} unlockCost={accessCost(await getAccessRule("creator_profile", profile.id))} defaultUsername={target?.username ?? creator} lockedCreator={target && !target.username ? { id: target.id, name: target.name } : undefined} currencyCode={currencyForCountry(profile.country).code} />
    </div>
  );
}
