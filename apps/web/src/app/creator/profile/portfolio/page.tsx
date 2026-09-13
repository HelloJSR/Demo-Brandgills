import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { PortfolioSection } from "../PortfolioSection";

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
      <div className="breadcrumb">
        <Link prefetch={false} className="bc-link" href="/creator/profile">
          My Profile
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Portfolio</span>
      </div>
      <PageHeader
        title="Portfolio"
        sub="Past brand work shown on your public profile and Media Kit."
        actions={
          <Link prefetch={false} href="/creator/profile" className="btn btn-secondary">
            <Icon name="close" size={15} /> Close
          </Link>
        }
      />
      <PortfolioSection items={portfolioItems ?? []} />
    </div>
  );
}
