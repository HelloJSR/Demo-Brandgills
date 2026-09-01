import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProfileForm } from "./ProfileForm";
import { PortfolioSection } from "./PortfolioSection";
import { ServicesSection } from "./ServicesSection";
import type { CreatorProfile } from "@brandgills/shared";
import Link from "next/link";

export default async function CreatorProfilePage() {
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
      .select("id, name, price, deliverables, turnaround_days")
      .eq("creator_id", profile.id)
      .order("created_at", { ascending: false }),
  ]);

  return (
    <div>
      <PageHeader
        title="My Profile"
        sub="This is what brands see when they view your profile."
        actions={
          <Link href="/creator/media-kit" className="btn btn-secondary">
            Preview Media Kit
          </Link>
        }
      />
      <div className="card">
        <ProfileForm creatorProfile={creatorProfile ?? null} />
      </div>
      <PortfolioSection items={portfolioItems ?? []} />
      <ServicesSection items={services ?? []} />
    </div>
  );
}
