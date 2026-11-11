import { TutorialsAdminPage } from "@/components/admin/tutorials/TutorialsAdminPage";

// LOCAL PREVIEW ONLY (never commit): Admin → Tutorials without signing in.
export default async function ZzTutorialsAdmin({ searchParams }: { searchParams: Promise<{ tab?: string; period?: string }> }) {
  return <TutorialsAdminPage sp={await searchParams} adminRole={null} />;
}
