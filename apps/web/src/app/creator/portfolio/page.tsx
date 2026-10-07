import { getCurrentProfile } from "@/lib/auth/require-role";
import { getPortfolioCollabs, getPortfolioItems } from "@/lib/portfolio-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { PortfolioShowcase } from "@/components/creator/PortfolioShowcase";

export default async function CreatorPortfolioPage() {
  const profile = await getCurrentProfile();
  const [portfolioItems, collabs] = await Promise.all([getPortfolioItems(profile.id), getPortfolioCollabs(profile.id)]);

  return (
    <div>
      <PageHeader title="Portfolio" sub="Past brand work shown on your public profile and Media Kit." />
      <PortfolioShowcase items={portfolioItems} collabs={collabs} />
    </div>
  );
}
