import { FormSection } from "@/components/admin/AdminFormPage";
import { toAdmin, ADMIN_CURRENCY_CODE } from "@/lib/format";
import type { MembershipPlan } from "@brandgills/shared";
import { AiTextarea } from "@/components/ai/AiTextarea";
import { audienceKinds, PLAN_AUDIENCE_KINDS, type PlanAudienceKind } from "@/lib/plan-audience";
import { ValidityField } from "./ValidityField";
import { TrialFields } from "./TrialFields";
import { parsePlanTrial } from "@/lib/plan-trial";

const KIND_TEXT: Record<PlanAudienceKind, { label: string; text: string }> = {
  creator: { label: "Creator", text: "Influencers and content creators" },
  brand: { label: "Brand", text: "Businesses running their own campaigns" },
  agency: { label: "Agency", text: "Agencies working for their clients" },
};

export function PlanFields({ plan }: { plan?: MembershipPlan }) {
  const trial = parsePlanTrial(plan as { access?: unknown; trial_days?: number | null } | undefined);
  return (
    <>
      <FormSection title="Plan" hint="Name, price, how long it lasts, and who can buy it.">
        <div className="field">
          <label htmlFor="name">Plan name</label>
          <input id="name" name="name" defaultValue={plan?.name} placeholder="e.g. Creator Pro" required />
        </div>
        <ValidityField days={plan?.duration_days ?? 30} />
        <div className="adm-fields-2">
          <div className="field">
            <label htmlFor="price">Price ({ADMIN_CURRENCY_CODE})</label>
            <input id="price" name="price" type="number" min="0" step="0.01" defaultValue={toAdmin(plan?.price_inr ?? 0)} required />
            <span className="hint">For one validity period (e.g. a month).</span>
          </div>
          <div className="field">
            <label htmlFor="price_yearly">Yearly price ({ADMIN_CURRENCY_CODE})</label>
            <input id="price_yearly" name="price_yearly" type="number" min="0" step="0.01" defaultValue={plan?.price_yearly_inr ? toAdmin(plan.price_yearly_inr) : ""} placeholder="Blank = no yearly option" />
            <span className="hint">Shown when members switch to Yearly. Lasts 365 days, with a year of the included credits.</span>
          </div>
        </div>
        <div className="field">
          <label>Available to</label>
          <div className="adm-check-grid" role="group" aria-label="Available to">
            {PLAN_AUDIENCE_KINDS.map((k) => (
              <label className="adm-toggle-row" key={k}>
                <input type="checkbox" name="audience_kind" value={k} defaultChecked={audienceKinds(plan?.audience ?? "all").includes(k)} />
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
            <label htmlFor="credits_included">Credits included</label>
            <input id="credits_included" name="credits_included" type="number" min="0" step="1" defaultValue={plan?.credits_included ?? 0} />
          </div>
          <div className="field">
            <label htmlFor="ai_monthly_limit">AI generations / month</label>
            <input id="ai_monthly_limit" name="ai_monthly_limit" type="number" min="0" step="1" defaultValue={plan?.ai_monthly_limit ?? ""} placeholder="Blank = unlimited" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="features">Benefits (one per line)</label>
          <AiTextarea id="features" name="features" rows={5} defaultValue={plan?.features.join("\n")} placeholder={"Priority listing in discovery\nVerified-badge fast track"} />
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
