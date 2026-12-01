import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProgramEditor } from "@/components/loyalty/ProgramEditor";
import { getMembers, getProgram, getRewards } from "@/lib/loyalty/data";

// Loyalty & Coupons → Loyalty program: how members earn, levels, stamp card and rewards.
export default async function LoyaltyProgramPage() {
  const profile = await getCurrentProfile();
  const [program, rewards, members, role] = await Promise.all([getProgram(profile.id), getRewards(profile.id), getMembers(profile.id), currentWorkspaceRole()]);
  return (
    <div>
      <PageHeader title="Loyalty program" sub="How members earn points and stamps, the levels, and the rewards they can get." />
      <ProgramEditor
        initial={program}
        rewards={rewards}
        memberPoints={members.map((m) => m.points)}
        memberStamps={members.map((m) => m.stamps)}
        canEdit={role !== "viewer"}
      />
    </div>
  );
}
