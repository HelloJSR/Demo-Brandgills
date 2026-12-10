import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { PageHeader } from "@/components/ui/PageHeader";
import { MembersBoard } from "@/components/loyalty/MembersBoard";
import { LeavingList } from "@/components/loyalty/LeavingList";
import { getMembers, getProgram, getRewards, getStores, nowMs } from "@/lib/loyalty/data";
import { leaving } from "@/lib/loyalty/types";

// Loyalty & Coupons → Members.
export default async function LoyaltyMembersPage() {
  const profile = await getCurrentProfile();
  const [members, program, rewards, stores, role] = await Promise.all([getMembers(profile.id), getProgram(profile.id), getRewards(profile.id), getStores(profile.id), currentWorkspaceRole()]);
  const canEdit = role !== "viewer";
  const away = leaving(members, nowMs());
  return (
    <div>
      <PageHeader title="Members" sub="Everyone in your loyalty program, with their points, level, stamps and codes." />
      <LeavingList banner canEdit={canEdit} rows={away.map((m) => ({ id: m.id, name: m.name || `+${m.mobile.slice(-4)}`, gap: m.gap, away: m.away, sent: !!m.comeback_sent_at }))} />
      <MembersBoard members={members} program={program} rewards={rewards} stores={stores} canEdit={canEdit} />
    </div>
  );
}
