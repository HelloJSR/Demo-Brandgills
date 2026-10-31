import { SalesAdminView, type Search } from "../_view";

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  return <SalesAdminView tab="sales" params={await searchParams} />;
}
