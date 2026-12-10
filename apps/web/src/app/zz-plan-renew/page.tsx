import { MembershipPlans } from "@/components/wallet/MembershipPlans";
import type { MembershipPlan } from "@brandgills/shared";

// Local preview (not pushed): the plan form's Billing options / Discount, and the
// plans as members see them. Sample data only; nothing is saved.
const AED = 22.7; // sample INR per AED
const plan = (id: string, name: string, monthly: number, quarterly: number | null, yearly: number | null, credits: number, features: string[], discount: { type: "pct" | "amount"; value: number } | null): MembershipPlan => ({
  id,
  name,
  audience: "brand,agency",
  price_inr: monthly * AED,
  duration_days: 30,
  credits_included: credits,
  ai_monthly_limit: null,
  features,
  active: true,
  sort_order: 0,
  created_at: "",
  updated_at: "",
  access: {
    billing: {
      periods: { monthly: monthly * AED, ...(quarterly ? { quarterly: quarterly * AED } : {}), ...(yearly ? { yearly: yearly * AED } : {}), ...(id === "p1" ? { custom: 699 * AED } : {}) },
      ...(id === "p1" ? { customDays: 45 } : {}),
      discount: discount ? { ...discount, value: discount.type === "amount" ? discount.value * AED : discount.value } : null,
    },
  } as unknown as MembershipPlan["access"],
});

const PLANS = [
  plan("p1", "Startup Plan", 499, 1299, 4499, 1000, ["Post up to 5 campaigns", "Creator discovery", "Chat with creators"], { type: "pct", value: 10 }),
  plan("p2", "Business Plan", 999, 2699, 8999, 2500, ["Post up to 20 campaigns", "Creator discovery", "Chat with creators", "Priority support", "WhatsApp marketing"], null),
  plan("p3", "Agency Plan", 1999, null, 17999, 6000, ["Unlimited campaigns", "Creator discovery", "Chat with creators", "Priority support", "WhatsApp marketing", "Client workspaces"], { type: "amount", value: 200 }),
];

export default function Page() {
  const ends = new Date(Date.now() + 12 * 86400000).toISOString();
  return (
    <div id="app" className="shell-console shell-admin">
      <div style={{ flex: 1, minWidth: 0, padding: 24, background: "var(--color-background)", minHeight: "100vh" }}>
        <MembershipPlans plans={PLANS} country="AE" currentPlan="Startup Plan" daysLeft={12} expiresAt={ends} />
      </div>
    </div>
  );
}
