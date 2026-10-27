import "../../pricing-board.css";
import { createClient } from "@/lib/supabase/server";
import { PricingBoard, type UnlockLine } from "@/components/admin/PricingBoard";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getPricingInsights } from "@/lib/admin/pricing-data";
import { ACCESS_RULES, ACCESS_RULE_KEYS, accessCost, type AccessRuleKey } from "@brandgills/shared";
import type { IconName } from "@/components/icons/Icon";
import type { PackageRow } from "./fields";

// Monetisation controls (§4.10, §4.11, §4.18): credit packages with their
// real sales, what credits unlock, and the platform fees. Packages are edited
// in a side drawer; the fees keep their own form page.
const UNLOCK_ICON: Record<AccessRuleKey, IconName> = {
  brand_identity_paid: "eye",
  brand_identity_barter: "eye",
  campaign_apply: "send",
  creator_profile: "creators",
  chat_contact: "chat",
};

export default async function AdminPricingPage() {
  const supabase = await createClient();
  const [settings, { data: packages }] = await Promise.all([getPlatformSettings(), supabase.from("credit_packages").select("*").order("sort_order")]);
  const rows = (packages ?? []) as PackageRow[];
  const insights = await getPricingInsights(rows);

  const unlocks: UnlockLine[] = ACCESS_RULE_KEYS.map((key) => {
    const rule = settings.access[key];
    const cost = accessCost(rule);
    return { key, label: ACCESS_RULES[key].title, cost: !rule.locked ? "Open" : cost > 0 ? `${cost} cr` : "Free", icon: UNLOCK_ICON[key] };
  });

  // The board keeps its own copy of the list while it is being dragged or toggled; a new key starts it again from the saved data.
  const signature = rows.map((p) => [p.id, p.sort_order, p.active, p.credits, p.price_inr, p.label, p.tag, p.audience].join(":")).join("|");

  return <PricingBoard key={signature} packages={rows} insights={insights} unlocks={unlocks} fees={{ creatorPct: settings.commission.default_pct, brandPct: settings.commission.brand_pct }} />;
}
