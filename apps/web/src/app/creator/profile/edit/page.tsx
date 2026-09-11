import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { ProfileForm } from "../ProfileForm";
import { PortfolioSection } from "../PortfolioSection";
import { ServicesSection } from "../ServicesSection";
import type { CreatorProfile } from "@brandgills/shared";

export default async function EditCreatorProfilePage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const [{ data: creatorProfile }, { data: portfolioItems }, { data: services }] = await Promise.all([
    supabase.from("creator_profiles").select("*").eq("profile_id", profile.id).maybeSingle<CreatorProfile>(),
    supabase
      .from("portfolio_items")
      .select("id, brand_name, campaign_name, platform, result_text")
      .eq("creator_id", profile.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("creator_services")
      .select("id, name, price, deliverables, turnaround_days, category, platforms, equipment, gear_specs, addon_label, addon_price")
      .eq("creator_id", profile.id)
      .order("created_at", { ascending: false }),
  ]);

  return (
    <div className="form-page-centered">
      <div className="breadcrumb">
        <Link prefetch={false} className="bc-link" href="/creator/profile">
          My Profile
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Edit</span>
      </div>
      <PageHeader
        title="Edit Profile"
        sub="This is what brands see when they view your profile."
        actions={
          <Link prefetch={false} href="/creator/profile" className="btn btn-secondary">
            <Icon name="close" size={15} /> Close
          </Link>
        }
      />
      <div className="card">
        <ProfileForm creatorProfile={creatorProfile ?? null} country={profile.country} />
      </div>
      <div>
        <PortfolioSection items={portfolioItems ?? []} />
        <ServicesSection items={services ?? []} />
      </div>
    </div>
  );
}
