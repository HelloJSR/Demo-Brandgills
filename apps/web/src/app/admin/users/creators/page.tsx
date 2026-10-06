import { UserSegmentPage } from "@/components/admin/UserSegmentPage";

export default function AdminCreatorsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  return <UserSegmentPage segment="creators" searchParams={searchParams} />;
}
