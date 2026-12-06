import { getCurrentProfile } from "@/lib/auth/require-role";
import { getDiscoverableCreators } from "@/lib/discovery-data";
import { getBrandLists } from "@/lib/brand-lists";
import { getNicheNames } from "@/lib/niches";
import { getBrandPrefs } from "@/lib/discovery-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { CreatorDiscoveryGrid } from "@/components/discovery/CreatorDiscoveryGrid";
import { followerTierBands } from "@/lib/follower-tiers";
import { getFollowerTiers } from "@/lib/follower-tiers-server";

export default async function BrandDiscoveryPage() {
  const profile = await getCurrentProfile();
  const [creators, lists, prefs, niches, tiers] = await Promise.all([getDiscoverableCreators(profile.id), getBrandLists(profile.id), getBrandPrefs(profile.id), getNicheNames(), getFollowerTiers()]);
  // Admin → Influencer Tiers as quick filters: each runs up to just below the next tier.
  const tierChips = followerTierBands(tiers)
    .filter((t) => t.active)
    .map((t) => ({ label: t.label, min: t.min, max: t.max === null ? null : t.max - 1 }));

  return (
    <div>
      <PageHeader title="Find Creators" sub="Compare verified creators by followers, engagement, rating and past work. Name, username and contact details stay private until you unlock." />
      <CreatorDiscoveryGrid creators={creators} country={profile.country}
        initialShortlist={lists.shortlist}
        initialRecent={lists.recent}
        trending={lists.trending}
        prefs={prefs}
        niches={niches}
        tierChips={tierChips}
      />
    </div>
  );
}
