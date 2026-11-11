import { FranchisePartnersPage } from "@/components/admin/FranchisePartnersPage";

export default function CountryFranchisePartnersPage({ searchParams }: { searchParams: Promise<{ q?: string; country?: string; saved?: string }> }) {
  return <FranchisePartnersPage kind="country" searchParams={searchParams} />;
}
