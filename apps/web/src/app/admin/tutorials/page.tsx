import { requireRole } from "@/lib/auth/require-role";
import { TutorialsAdminPage } from "@/components/admin/tutorials/TutorialsAdminPage";

// Admin → Content & Support → Tutorials: lessons, courses, the "Watch how"
// page map, feedback, analytics and settings for every portal's Learn page.
export default async function AdminTutorialsPage({ searchParams }: { searchParams: Promise<{ tab?: string; period?: string }> }) {
  const [sp, admin] = await Promise.all([searchParams, requireRole("admin")]);
  return <TutorialsAdminPage sp={sp} adminRole={admin.admin_role ?? null} />;
}
