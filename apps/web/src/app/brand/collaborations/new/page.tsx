import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { InviteCreatorForm } from "@/components/collaboration/InviteCreatorForm";

export default async function InviteCreatorPage({ searchParams }: { searchParams: Promise<{ creator?: string }> }) {
  const profile = await getCurrentProfile();
  const { creator } = await searchParams;

  return (
    <div className="form-page-centered">
      <div className="breadcrumb">
        <Link prefetch={false} className="bc-link" href="/brand/collaborations">
          Collaborations
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Invite a Creator</span>
      </div>
      <PageHeader
        title="Invite a Creator"
        sub="Start a new collaboration — sends an invitation the creator can accept or decline."
        actions={
          <Link prefetch={false} href="/brand/collaborations" className="btn btn-secondary">
            <Icon name="close" size={15} /> Cancel
          </Link>
        }
      />
      <InviteCreatorForm availableCredits={profile.credits ?? 0} defaultUsername={creator} />
    </div>
  );
}
