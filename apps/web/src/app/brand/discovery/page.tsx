import { getCurrentProfile } from "@/lib/auth/require-role";
import { getDiscoverableCreators } from "@/lib/discovery-data";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getBrandLists } from "@/lib/brand-lists";
import { getBrandPrefs } from "@/lib/discovery-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { CreatorDiscoveryGrid } from "@/components/discovery/CreatorDiscoveryGrid";

export default async function BrandDiscoveryPage() {
  const profile = await getCurrentProfile();
  const [creators, settings, lists, prefs] = await Promise.all([getDiscoverableCreators(profile.id), getPlatformSettings(), getBrandLists(profile.id), getBrandPrefs(profile.id)]);

  return (
    <div>
      <PageHeader title="Find Creators" sub="Compare verified creators by followers, engagement, rating and past work. Name, username and contact details stay private until you unlock." />
      <CreatorDiscoveryGrid creators={creators} country={profile.country}
        initialShortlist={lists.shortlist}
        initialRecent={lists.recent}
        trending={lists.trending}
        prefs={prefs}
      />
    </div>
  );
}
