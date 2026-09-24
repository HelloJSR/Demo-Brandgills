import { getCurrentProfile } from "@/lib/auth/require-role";
import { getMyCollaborations, type MyCollabGroup } from "@/lib/my-collaborations-data";
import { MyCollaborationsBoard } from "@/components/collaboration/MyCollaborationsBoard";

const GROUPS: MyCollabGroup[] = ["invites", "applied", "active", "completed", "declined"];

// Creator → My Collaborations: brand invites, applications, active deals,
// completed and declined — one page (it replaced the separate "My Campaigns"
// applications page).
export default async function CreatorMyCollaborationsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [{ tab }, profile] = await Promise.all([searchParams, getCurrentProfile()]);
  const items = await getMyCollaborations(profile.id);

  // Open on the tab that needs attention first, unless one was asked for.
  const requested = GROUPS.find((g) => g === tab);
  const firstNonEmpty = (["invites", "active", "applied", "completed", "declined"] as MyCollabGroup[]).find((g) => items.some((i) => i.group === g));
  const initialTab = requested ?? firstNonEmpty ?? "invites";

  return <MyCollaborationsBoard key={initialTab} items={items} initialTab={initialTab} country={profile.country} />;
}
