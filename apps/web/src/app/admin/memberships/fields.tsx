import { FormSection } from "@/components/admin/AdminFormPage";
import { toAdmin, ADMIN_CURRENCY_CODE } from "@/lib/format";
import type { MembershipPlan } from "@brandgills/shared";
import { AiTextarea } from "@/components/ai/AiTextarea";

export const AUDIENCE_LABEL: Record<MembershipPlan["audience"], string> = {
  creator: "Creator",
  brand: "Brand",
  agency: "Agency",
  all: "Everyone",
};

export function PlanFields({ plan }: { plan?: MembershipPlan }) {
  return (
    <>
      <FormSection title="Plan" hint="Name, who can buy it, and the price.">
        <div className="adm-fields-2">
          <div className="field">
            <label htmlFor="name">Plan name</label>
            <input id="name" name="name" defaultValue={plan?.name} placeholder="e.g. Creator Pro" required />
          </div>
          <div className="field">
            <label htmlFor="audience">Available to</label>
            <select id="audience" name="audience" defaultValue={plan?.audience ?? "all"}>
              {(Object.keys(AUDIENCE_LABEL) as MembershipPlan["audience"][]).map((a) => (
                <option key={a} value={a}>
                  {AUDIENCE_LABEL[a]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="price">Price ({ADMIN_CURRENCY_CODE})</label>
            <input id="price" name="price" type="number" min="0" step="0.01" defaultValue={toAdmin(plan?.price_inr ?? 0)} required />
          </div>
          <div className="field">
            <label htmlFor="duration_days">Duration (days)</label>
            <input id="duration_days" name="duration_days" type="number" min="1" step="1" defaultValue={plan?.duration_days ?? 30} required />
          </div>
        </div>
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
