import { PlansView, type PlansSearch } from "../PlansView";

// Admin → Membership Plans → Creators: only the plans creators can buy.
export default async function CreatorPlansPage({ searchParams }: { searchParams: Promise<PlansSearch> }) {
  return <PlansView who="creator" params={await searchParams} />;
}
