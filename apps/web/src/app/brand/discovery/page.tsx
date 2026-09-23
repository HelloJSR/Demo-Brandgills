import { getCurrentProfile } from "@/lib/auth/require-role";
import { getDiscoverableCreators } from "@/lib/discovery-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { CreatorDiscoveryGrid } from "@/components/discovery/CreatorDiscoveryGrid";

export default async function BrandDiscoveryPage() {
  const profile = await getCurrentProfile();
  const creators = await getDiscoverableCreators(profile.id);

  return (
    <div>
      <PageHeader title="Creator Discovery" sub="Search and filter verified creators. Handles unlock with credits to view full profiles and media kits." />
      <CreatorDiscoveryGrid creators={creators} country={profile.country} />
    </div>
  );
}
