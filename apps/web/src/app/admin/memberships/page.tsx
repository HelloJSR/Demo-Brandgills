import { PlansView, type PlansSearch } from "./PlansView";

// Admin → Membership Plans: every plan, creator plans and brand & agency plans
// each under its own heading (PlansView.tsx).
export default async function AdminMembershipsPage({ searchParams }: { searchParams: Promise<PlansSearch> }) {
  return <PlansView who="all" params={await searchParams} />;
}
