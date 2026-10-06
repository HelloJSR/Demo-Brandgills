import { getAccessRule } from "@/lib/access";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getDiscoverableCreators } from "@/lib/discovery-data";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getBrandLists } from "@/lib/brand-lists";
import { getBrandPrefs } from "@/lib/discovery-data";
import { accessCost } from "@brandgills/shared";
import { PageHeader } from "@/components/ui/PageHeader";
import { CreatorDiscoveryGrid } from "@/components/discovery/CreatorDiscoveryGrid";

export default async function BrandDiscoveryPage() {
  const profile = await getCurrentProfile();
  const [creators, settings, lists, prefs] = await Promise.all([getDiscoverableCreators(profile.id), getPlatformSettings(), getBrandLists(profile.id), getBrandPrefs(profile.id)]);

  return (
    <div>
      <PageHeader title="Creator Discovery" sub="Search and filter verified creators. Handles unlock with credits to view full profiles and media kits." />
      <CreatorDiscoveryGrid creators={creators} country={profile.country} unlockCost={accessCost(await getAccessRule("creator_profile", profile.id))}
        initialShortlist={lists.shortlist}
        initialRecent={lists.recent}
        trending={lists.trending}
        prefs={prefs}
      />
    </div>
  );
}
