import { FranchisePartnersPage } from "@/components/admin/FranchisePartnersPage";

export default function StateFranchisePartnersPage({ searchParams }: { searchParams: Promise<{ q?: string; country?: string; saved?: string }> }) {
  return <FranchisePartnersPage kind="state" searchParams={searchParams} />;
}
