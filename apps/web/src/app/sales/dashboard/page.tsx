import { requireRole } from "@/lib/auth/require-role";
import { DashboardStub } from "@/components/dashboard/DashboardStub";

export default async function SalesDashboardPage() {
  const profile = await requireRole("sales");
  return (
    <DashboardStub
      roleLabel="Sales"
      phaseNote="Phase 4 (Admin Portal) will build out referral tracking and commission management here."
      profile={profile}
    />
  );
}
