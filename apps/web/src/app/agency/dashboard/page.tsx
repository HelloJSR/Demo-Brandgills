import { requireRole } from "@/lib/auth/require-role";
import { DashboardStub } from "@/components/dashboard/DashboardStub";

export default async function AgencyDashboardPage() {
  const profile = await requireRole("agency");
  return (
    <DashboardStub
      roleLabel="Agency"
      phaseNote="Phase 3 (Brand Portal) will build out the multi-brand agency workspace here."
      profile={profile}
    />
  );
}
