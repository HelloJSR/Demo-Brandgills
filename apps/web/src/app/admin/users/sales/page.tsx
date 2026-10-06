import { UserSegmentPage } from "@/components/admin/UserSegmentPage";

export default function AdminSalesUsersPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  return <UserSegmentPage segment="sales" searchParams={searchParams} />;
}
