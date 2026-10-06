import Link from "next/link";
import { getAccessRule } from "@/lib/access";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { InviteCreatorForm } from "@/components/collaboration/InviteCreatorForm";
import { getPlatformSettings } from "@/lib/platform-settings";
import { accessCost } from "@brandgills/shared";
import { currencyForCountry } from "@/lib/currency";

export default async function InviteCreatorPage({ searchParams }: { searchParams: Promise<{ creator?: string }> }) {
  const profile = await getCurrentProfile();
  const { creator } = await searchParams;
  const settings = await getPlatformSettings();

  return (
    <div className="form-page-wide">
      <div className="breadcrumb">
        <Link className="bc-link" href="/brand/collaborations">
          Collaborations
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Invite a Creator</span>
      </div>
      <PageHeader
        title="Invite a Creator"
        sub="Start a new collaboration — sends an invitation the creator can accept or decline."
        actions={
          <Link href="/brand/collaborations" className="btn btn-secondary">
            <Icon name="close" size={15} /> Cancel
          </Link>
        }
      />
      <InviteCreatorForm availableCredits={profile.credits ?? 0} unlockCost={accessCost(await getAccessRule("creator_profile", profile.id))} defaultUsername={creator} currencyCode={currencyForCountry(profile.country).code} />
    </div>
  );
}
