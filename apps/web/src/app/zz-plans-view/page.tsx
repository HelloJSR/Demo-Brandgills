import { PlansView, type PlanWho } from "../admin/memberships/PlansView";

// Local preview (not pushed): Admin → Membership Plans with its Creators / Brands sub-views.
export default async function Page({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const w = (await searchParams).who;
  const who: PlanWho = w === "creator" || w === "brand" ? w : "all";
  return (
    <div id="app" className="shell-console shell-admin">
      <div style={{ flex: 1, minWidth: 0, padding: 24, background: "var(--color-background)", minHeight: "100vh" }}>
        <PlansView who={who} params={{}} />
      </div>
    </div>
  );
}
