import { PlansView, type PlansSearch } from "../PlansView";

// Admin → Membership Plans → Brands / Agencies: only the plans brands and agencies can buy.
export default async function BrandPlansPage({ searchParams }: { searchParams: Promise<PlansSearch> }) {
  return <PlansView who="brand" params={await searchParams} />;
}
