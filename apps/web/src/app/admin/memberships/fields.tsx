import { FormSection } from "@/components/admin/AdminFormPage";
import { toAdmin, ADMIN_CURRENCY_CODE } from "@/lib/format";
import type { MembershipPlan } from "@brandgills/shared";
import { AiTextarea } from "@/components/ai/AiTextarea";
import { audienceKinds, PLAN_AUDIENCE_KINDS, type PlanAudienceKind } from "@/lib/plan-audience";
import { BillingFields, type BillingInitial } from "./BillingFields";
import { parsePlanBilling, planOptions } from "@/lib/plan-billing";
import { TrialFields } from "./TrialFields";
import { parsePlanTrial } from "@/lib/plan-trial";

const KIND_TEXT: Record<PlanAudienceKind, { label: string; text: string }> = {
  creator: { label: "Creator", text: "Influencers and content creators" },
  brand: { label: "Brand", text: "Businesses running their own campaigns" },
  agency: { label: "Agency", text: "Agencies working for their clients" },
};

/** The plan's billing options and discount as the form shows them (admin currency). */
function billingInitial(plan?: MembershipPlan): BillingInitial {
  if (!plan) return { prices: { monthly: 0 }, offers: {} };
  const billing = parsePlanBilling(plan);
  const prices: BillingInitial["prices"] = {};
  const offers: BillingInitial["offers"] = {};
  if (billing) {
    // Discount prices as members pay them (an older plan-wide discount shows per option).
    for (const o of planOptions(plan)) {
      if (!o.period) continue;
      prices[o.period] = toAdmin(o.listInr);
      if (o.priceInr < o.listInr) offers[o.period] = toAdmin(o.priceInr);
    }
    const custom = billing.customDays ? { customDays: billing.customDays } : {};
    // Discounts typed as % off show as % again.
    const raw = (plan.access as { billing?: { mode?: string; pct?: Record<string, unknown> } } | null)?.billing;
    if (raw?.mode === "pct") {
      const pct: BillingInitial["offers"] = {};
      for (const [k, v] of Object.entries(raw.pct ?? {})) if (k in prices && Number(v) > 0) pct[k as keyof BillingInitial["offers"]] = Number(v);
      return { prices, offers, mode: "pct", pct, ...custom };
    }
    return { prices, offers, ...custom };
  }
  // A plan saved before billing options: its own validity, plus its yearly price.
  for (const o of planOptions(plan)) if (o.period) prices[o.period] = toAdmin(o.listInr);
  if (Object.keys(prices).length === 0) prices.monthly = toAdmin(Number(plan.price_inr));
  return { prices, offers };
}

/** Credits per month: older plans kept them per validity period. */
function creditsPerMonth(plan?: MembershipPlan): number {
  if (!plan) return 0;
  const credits = Number(plan.credits_included ?? 0);
  if (parsePlanBilling(plan)) return credits;
  return Math.round(credits / Math.max(1, Math.round(Number(plan.duration_days) / 30)));
}

export function PlanFields({ plan, audience }: { plan?: MembershipPlan; audience?: string }) {
  const trial = parsePlanTrial(plan as { access?: unknown; trial_days?: number | null } | undefined);
  return (
    <>
      <FormSection title="Plan" hint="Name, how members can pay and at what price, any discount, and who can buy it.">
        <div className="field">
          <label htmlFor="name">Plan name</label>
          <input id="name" name="name" defaultValue={plan?.name} placeholder="e.g. Creator Pro" required />
        </div>
        <BillingFields initial={billingInitial(plan)} currency={ADMIN_CURRENCY_CODE} />
        <div className="field">
          <label>Available to</label>
          <div className="adm-check-grid" role="group" aria-label="Available to">
            {PLAN_AUDIENCE_KINDS.map((k) => (
              <label className="adm-toggle-row" key={k}>
                <input type="checkbox" name="audience_kind" value={k} defaultChecked={audienceKinds(plan?.audience ?? audience ?? "all").includes(k)} />
                <div>
                  <b>{KIND_TEXT[k].label}</b>
                  <span>{KIND_TEXT[k].text}</span>
                </div>
              </label>
            ))}
          </div>
          <span className="hint">Tick one or more. All three ticked = everyone.</span>
        </div>
      </FormSection>

      <FormSection title="Trial" hint="Let members try the plan first: free or paid, for some days or until a date, with or without a card.">
        <TrialFields trial={trial} priceAdmin={toAdmin(trial.priceInr)} currency={ADMIN_CURRENCY_CODE} planId={plan?.id} />
      </FormSection>

      <FormSection title="What's included" hint="Credits are added when the plan is activated; the AI limit resets monthly.">
        <div className="adm-fields-2">
          <div className="field">
            <label htmlFor="credits_included">Credits included (per month)</label>
            <input id="credits_included" name="credits_included" type="number" min="0" step="1" defaultValue={creditsPerMonth(plan)} />
            <span className="hint">Quarterly gets 3×, yearly 12×, custom by its days (30 days = 1 month).</span>
          </div>
          <div className="field">
            <label htmlFor="ai_monthly_limit">AI generations / month</label>
            <input id="ai_monthly_limit" name="ai_monthly_limit" type="number" min="0" step="1" defaultValue={plan?.ai_monthly_limit ?? ""} placeholder="Blank = unlimited" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="features">Benefits (one per line)</label>
          <AiTextarea id="features" suggest="plan_features" name="features" rows={5} defaultValue={plan?.features.join("\n")} placeholder={"Priority listing in discovery\nVerified-badge fast track"} />
        </div>
      </FormSection>

      <FormSection title="Visibility">
        <div className="field" style={{ maxWidth: 220 }}>
          <label htmlFor="sort_order">Display order</label>
          <input id="sort_order" name="sort_order" type="number" step="1" defaultValue={plan?.sort_order ?? 0} />
        </div>
        <label className="adm-toggle-row">
          <input type="checkbox" name="active" defaultChecked={plan ? plan.active : true} />
          <div>
            <b>Active</b>
            <span>Inactive plans are hidden from users; existing members keep their plan until it expires.</span>
          </div>
        </label>
      </FormSection>
    </>
  );
}
