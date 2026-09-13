import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { ServicesSection } from "../ServicesSection";
import type { CreatorService } from "@brandgills/shared";

export default async function CreatorPackagesPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const { data: services } = await supabase
    .from("creator_services")
    .select("id, name, price, description, deliverables, turnaround_days, category, platforms, equipment, gear_specs, addon_label, addon_price")
    .eq("creator_id", profile.id)
    .order("created_at", { ascending: false });

  return (
    <div className="form-page-centered">
      <div className="breadcrumb">
        <Link prefetch={false} className="bc-link" href="/creator/profile">
          My Profile
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Packages &amp; Pricing</span>
      </div>
      <PageHeader
        title="Packages & Pricing"
        sub="Your official rate card — shown on your public profile and Media Kit."
        actions={
          <Link prefetch={false} href="/creator/profile" className="btn btn-secondary">
            <Icon name="close" size={15} /> Close
          </Link>
        }
      />
      <ServicesSection items={(services ?? []) as CreatorService[]} initialEditId={edit} />
    </div>
  );
}
