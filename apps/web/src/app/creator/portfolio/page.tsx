import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { PortfolioSection } from "../profile/PortfolioSection";

export default async function CreatorPortfolioPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const { data: portfolioItems } = await supabase
    .from("portfolio_items")
    .select("id, brand_name, campaign_name, platform, result_text, cover_url")
    .eq("creator_id", profile.id)
    .order("created_at", { ascending: false });

  return (
    <div className="form-page-centered">
      <PageHeader title="Portfolio" sub="Past brand work shown on your public profile and Media Kit." />
      <PortfolioSection items={portfolioItems ?? []} />
    </div>
  );
}
