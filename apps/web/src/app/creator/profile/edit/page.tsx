import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { ProfileForm } from "../ProfileForm";
import { ChangePasswordCard } from "@/components/account/ChangePasswordCard";
import { CertificationsEditor } from "@/components/creator/CertificationsEditor";
import { CreatorVerificationCard } from "@/components/verification/CreatorVerificationCard";
import type { CreatorProfile } from "@brandgills/shared";

export default async function EditCreatorProfilePage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const { data: creatorProfile } = await supabase
    .from("creator_profiles")
    .select("*")
    .eq("profile_id", profile.id)
    .maybeSingle<CreatorProfile>();

  return (
    <div className="form-page-centered">
      <div className="breadcrumb">
        <Link className="bc-link" href="/creator/profile">
          My Profile
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Edit</span>
      </div>
      <PageHeader
        title="Edit Profile"
        sub="This is what brands see when they view your profile."
        actions={
          <Link href="/creator/profile" className="btn btn-secondary">
            <Icon name="close" size={15} /> Close
          </Link>
        }
      />
      <div className="card">
        <ProfileForm creatorProfile={creatorProfile ?? null} country={profile.country} displayName={profile.full_name || profile.username || ""} />
      </div>
      <CertificationsEditor initial={creatorProfile?.certifications ?? []} />
      <ChangePasswordCard />
      <CreatorVerificationCard profileId={profile.id} country={profile.country} status={creatorProfile?.verification_status ?? "unverified"} />
      <div className="input-row mt-16">
        <Link href="/creator/profile/portfolio" className="card card-interactive card-link-row">
          <div>
            <div className="fw-600">Portfolio</div>
            <div className="text-xs text-muted mt-8">Add and manage your past brand work</div>
          </div>
          <Icon name="chevronRight" size={14} />
        </Link>
        <Link href="/creator/profile/packages" className="card card-interactive card-link-row">
          <div>
            <div className="fw-600">Packages &amp; Pricing</div>
            <div className="text-xs text-muted mt-8">Manage your official rate card</div>
          </div>
          <Icon name="chevronRight" size={14} />
        </Link>
      </div>
    </div>
  );
}
