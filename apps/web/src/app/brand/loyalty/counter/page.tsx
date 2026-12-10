import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { PageHeader } from "@/components/ui/PageHeader";
import { Counter } from "@/components/loyalty/Counter";
import { getProgram, getRewards, getStaff, getStores } from "@/lib/loyalty/data";

// Loyalty & Coupons → Redeem at counter: check codes, add purchases, stamps and rewards. Includes staff mode for a counter tablet.
export default async function LoyaltyCounterPage() {
  const profile = await getCurrentProfile();
  const [program, rewards, stores, staff, role] = await Promise.all([getProgram(profile.id), getRewards(profile.id), getStores(profile.id), getStaff(profile.id), currentWorkspaceRole()]);
  return (
    <div>
      <PageHeader title="Redeem at counter" sub="Check a coupon code or a member's mobile, then redeem, add points, stamps or rewards." />
      <Counter program={program} rewards={rewards.filter((r) => r.active)} stores={stores} staff={staff} canEdit={role !== "viewer"} canManageStaff={role === "owner" || role === "admin"} />
    </div>
  );
}
