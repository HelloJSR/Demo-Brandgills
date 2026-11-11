import { TeamTreeChart, type TreeNode, type TreeSale } from "@/components/admin/TeamTreeChart";

// Local preview of the admin Team Tree with sample people (not pushed).
const ITEMS: [string, string][] = [
  ["Growth membership · 1 year", "AED 1,800.00"],
  ["Starter membership · 3 months", "AED 450.00"],
  ["Credit pack · 120 credits", "AED 600.00"],
];
const CUSTOMERS: [string, string, string][] = [
  ["Luxeva Cosmetics", "Brand", "Dubai, United Arab Emirates"],
  ["Orbit Media", "Agency", "Sharjah, United Arab Emirates"],
  ["Ananya Creates", "Creator", "Jaipur, India"],
];
const salesFor = (count: number): TreeSale[] =>
  Array.from({ length: count }, (_, k) => {
    const [item, amount] = ITEMS[k % 3];
    const [customer, customerType, region] = CUSTOMERS[(k + 1) % 3];
    return { ref: `RS-2610-${(4096 + k * 97).toString(16).toUpperCase()}`, customer, customerType, item, amount, status: k === 0 ? "pending" : "paid", date: `2026-10-${String(28 - k * 3).padStart(2, "0")}T10:00:00Z`, region, thisMonth: k < 3 };
  });
const n = (id: string, name: string, salesCount: number, monthPct: number | null, children: TreeNode[] = [], place = "Dubai, United Arab Emirates", joined = "2026-04-01T00:00:00Z"): TreeNode => ({
  id,
  name,
  code: id.toUpperCase().padEnd(8, "X").slice(0, 8),
  photo: null,
  place,
  joined,
  sales: salesCount,
  revenueShort: salesCount ? `AED ${(salesCount * 0.9).toFixed(1)}K` : "AED 0",
  all: { count: salesCount, paidCount: Math.max(0, salesCount - 1), revenue: `AED ${(salesCount * 900).toLocaleString("en-US")}.00`, paidRevenue: `AED ${(Math.max(0, salesCount - 1) * 900).toLocaleString("en-US")}.00` },
  month: { count: Math.min(3, salesCount), paidCount: Math.max(0, Math.min(3, salesCount) - 1), revenue: "AED 2,850.00", paidRevenue: "AED 2,400.00" },
  commission: `AED ${(salesCount * 90).toLocaleString("en-US")}.00`,
  teamEarned: children.length ? "AED 50.00" : "",
  target: monthPct === null ? null : "AED 4,000.00",
  monthPct,
  salesList: salesFor(salesCount),
  regions: salesCount ? [{ name: "Dubai", count: Math.ceil(salesCount / 2) }, { name: "Sharjah", count: Math.floor(salesCount / 2) }].filter((r) => r.count) : [],
  children,
});

const roots: TreeNode[] = [
  n("inayat01", "Inayat Khan", 6, 105, [n("preeti02", "Preeti Sharma", 3, 60, [n("rahul03", "Rahul Verma", 0, 0, [], "Delhi, India", "2026-10-20T00:00:00Z"), n("sana04", "Sana Ali", 2, 80)], "Jaipur, India"), n("amit05", "Amit Joshi", 1, 20, [], "Pune, India")]),
  n("priya06", "Priya Mehra", 4, 87, [n("kabir07", "Kabir Singh", 2, 45), n("neha08", "Neha Gupta", 0, 10), n("arjun09", "Arjun Nair", 3, 140)], "Mumbai, India"),
  n("kavya10", "Kavya Reddy", 2, 72, [], "Hyderabad, India"),
  n("ty11", "Tyler Young", 0, null),
];

export default function Page() {
  return (
    <div style={{ padding: 24, background: "var(--color-background)", minHeight: "100vh" }}>
      <div className="card" style={{ padding: 20 }}>
        <h3 style={{ marginTop: 0 }}>Team Tree</h3>
        <TeamTreeChart roots={roots} />
      </div>
    </div>
  );
}
