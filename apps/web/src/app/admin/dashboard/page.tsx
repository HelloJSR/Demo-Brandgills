import { requireRole } from "@/lib/auth/require-role";
import { DashboardStub } from "@/components/dashboard/DashboardStub";

export default async function AdminDashboardPage() {
  const profile = await requireRole("admin");
  return (
    <DashboardStub
      roleLabel="Admin"
      phaseNote="Phase 4 (Admin Portal) will build out the full moderation console here. The user approval API is already live — see apps/api."
      profile={profile}
    />
  );
}
