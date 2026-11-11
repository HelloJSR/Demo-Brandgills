import { getCurrentProfile } from "@/lib/auth/require-role";
import { getNicheNames } from "@/lib/niches";
import { getMyCollaborations, type MyCollabGroup } from "@/lib/my-collaborations-data";
import { MyCollaborationsBoard } from "@/components/collaboration/MyCollaborationsBoard";

const GROUPS: MyCollabGroup[] = ["active", "completed", "cancelled"];

// Creator → My Collaborations: collaborations whose agreement both sides
// have signed — active, completed and cancelled.
export default async function CreatorMyCollaborationsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [{ tab }, profile] = await Promise.all([searchParams, getCurrentProfile()]);
  const items = await getMyCollaborations(profile.id);

  // Open on the first tab that has something, unless one was asked for.
  // Older links said "declined": that tab is now "cancelled".
  const requested = GROUPS.find((g) => g === (tab === "declined" ? "cancelled" : tab));
  const firstNonEmpty = GROUPS.find((g) => items.some((i) => i.group === g));
  const initialTab = requested ?? firstNonEmpty ?? "active";

  return <MyCollaborationsBoard key={initialTab} items={items} niches={await getNicheNames()} initialTab={initialTab} country={profile.country} today={new Date().toISOString().slice(0, 10)} />;
}
