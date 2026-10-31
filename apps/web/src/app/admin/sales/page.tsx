import { redirect } from "next/navigation";
import { SalesAdminView, type Search } from "./_view";

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  // Old links: the three parts used to be tabs of this one page.
  if (params.tab === "tree") redirect("/admin/sales/tree");
  if (params.tab === "sales") redirect(`/admin/sales/referrals${params.sales ? `?sales=${params.sales}` : ""}`);
  return <SalesAdminView tab="team" params={params} />;
}
