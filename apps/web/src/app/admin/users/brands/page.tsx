import { UserSegmentPage } from "@/components/admin/UserSegmentPage";

export default function AdminBrandsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  return <UserSegmentPage segment="brands" searchParams={searchParams} />;
}
