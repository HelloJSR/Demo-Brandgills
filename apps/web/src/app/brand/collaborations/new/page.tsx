import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { InviteCreatorForm } from "@/components/collaboration/InviteCreatorForm";

export default async function InviteCreatorPage() {
  const profile = await getCurrentProfile();

  return (
    <div>
      <div className="breadcrumb">
        <Link className="bc-link" href="/brand/collaborations" prefetch={false}>
          Collaborations
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Invite a Creator</span>
      </div>
      <PageHeader
        title="Invite a Creator"
        sub="Start a new collaboration — sends an invitation the creator can accept or decline."
        actions={
          <Link href="/brand/collaborations" className="btn btn-secondary" prefetch={false}>
            <Icon name="close" size={15} /> Cancel
          </Link>
        }
      />
      <InviteCreatorForm availableCredits={profile.credits ?? 0} />
    </div>
  );
}
