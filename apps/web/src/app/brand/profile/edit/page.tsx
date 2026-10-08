import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { BrandProfileForm } from "../BrandProfileForm";
import { ChangePasswordCard } from "@/components/account/ChangePasswordCard";
import type { BrandProfile } from "@brandgills/shared";
import { orgLabel } from "@/lib/portal";

export default async function EditBrandProfilePage() {
  const profile = await getCurrentProfile();
  const org = orgLabel(profile);
  const supabase = await createClient();

  const { data: brandProfile } = await supabase.from("brand_profiles").select("*").eq("profile_id", profile.id).maybeSingle<BrandProfile>();

  return (
    <div className="form-page-centered">
      <div className="breadcrumb">
        <Link className="bc-link" href="/brand/profile">
          {org} Profile
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Edit</span>
      </div>
      <PageHeader
        title={`Edit ${org} Profile`}
        sub="This is what creators see once you're connected."
        actions={
          <Link href="/brand/profile" className="btn btn-secondary">
            <Icon name="close" size={15} /> Close
          </Link>
        }
      />
      <div className="card">
        <BrandProfileForm profile={profile} brandProfile={brandProfile ?? null} org={org} />
      </div>
      <ChangePasswordCard />
    </div>
  );
}
