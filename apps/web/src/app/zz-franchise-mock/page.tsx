import { FranchiseDashboard, type FranchiseRow, type FranchiseArea } from "@/components/admin/FranchiseDashboard";

// Local preview only (never committed): the real page component with sample data.
const R = (id: string, name: string, state: string, pct: number, covered: number, areaSales: number, monthEarned: number, pending: number, target: FranchiseRow["target"] = null): FranchiseRow => ({
  id, profileId: `u-${id}`, name, active: true, ownPct: 10, country: "IN", countryName: "India", state, area: state, pct, covered, areaSales, monthEarned, pending, target,
});
const rows: FranchiseRow[] = [
  R("p1", "Rahul Sharma", "Maharashtra", 2, 2, 9900, 198, 198, { amount: 20000, pct: 89, image: null, note: "Reach AED 20k and win a Goa trip for two." }),
  R("p2", "Neha Gupta", "Delhi", 2, 1, 3850, 77, 77),
];
const areas: FranchiseArea[] = [
  { key: "IN:Maharashtra", label: "Maharashtra", sub: "India", members: 3, partner: { name: "Rahul Sharma", pct: 2 } },
  { key: "IN:Delhi", label: "Delhi", sub: "India", members: 2, partner: { name: "Neha Gupta", pct: 2 } },
  { key: "IN:Karnataka", label: "Karnataka", sub: "India", members: 1, partner: null },
  { key: "IN:Gujarat", label: "Gujarat", sub: "India", members: 1, partner: null },
];
const weeks = Array.from({ length: 26 }, (_, i) => new Date(Date.UTC(2026, 4, 11) + i * 7 * 86400000).toISOString().slice(0, 10));
const commission = weeks.map((_, i) => Math.round(30 + i * 2 + Math.sin(i / 2) * 12));

export default function Page() {
  return (
    <div className="shell-console" style={{ position: "fixed", inset: 0, overflow: "auto", background: "var(--color-background, #070708)", padding: 28 }}>
      <FranchiseDashboard
        kind="state"
        canEdit
        savedKey={null}
        rows={rows}
        areas={areas}
        weeks={weeks}
        commission={commission}
        change={{ sales: 14.01, commission: 9.4 }}
        holders={[{ profileId: "u-p1", name: "Rahul Sharma", kind: "state", country: "IN", state: "Maharashtra", pct: 2 }]}
        members={[{ id: "u-p1", country: "IN", state: "Maharashtra" }, { id: "m2", country: "IN", state: "Maharashtra" }, { id: "m3", country: "IN", state: "Karnataka" }]}
        memberOptions={[{ id: "m3", name: "Sneha Rao", country: "IN", state: "Karnataka", place: "Karnataka, India", role: null, active: true }]}
      />
    </div>
  );
}
