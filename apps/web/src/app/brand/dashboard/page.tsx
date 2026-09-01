import { requireRole } from "@/lib/auth/require-role";
import { DashboardStub } from "@/components/dashboard/DashboardStub";

export default async function BrandDashboardPage() {
  const profile = await requireRole("brand");
  return (
    <DashboardStub
      roleLabel="Brand"
      phaseNote="Phase 3 (Brand Portal) will build out creator discovery, campaign management, marketing automation and more here."
      profile={profile}
    />
  );
}
