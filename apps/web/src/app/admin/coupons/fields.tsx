import { FormSection } from "@/components/admin/AdminFormPage";
import { toAdmin, ADMIN_CURRENCY_CODE } from "@/lib/format";
import type { Coupon } from "@/lib/coupons";

export const AUDIENCE_OPTIONS: { key: "creator" | "brand" | "agency"; label: string; hint: string }[] = [
  { key: "creator", label: "Creators", hint: "Influencers and content creators" },
  { key: "brand", label: "Brands", hint: "Businesses running campaigns" },
  { key: "agency", label: "Agencies", hint: "Agencies managing client brands" },
];

const dateValue = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : "");

export function CouponFields({ coupon, plans }: { coupon?: Coupon; plans: { id: string; name: string; audience: string }[] }) {
  const audiences = coupon?.audiences ?? ["creator", "brand", "agency"];
  return (
    <>
      <FormSection title="Code & discount" hint="Members type this code when they buy a membership.">
        <div className="adm-fields-2">
          <div className="field">
            <label htmlFor="code">Coupon code</label>
            <input id="code" name="code" defaultValue={coupon?.code} placeholder="e.g. WELCOME20" required maxLength={24} style={{ textTransform: "uppercase", letterSpacing: "0.06em" }} />
            <div className="hint">Letters and numbers only, 3 to 24 characters.</div>
          </div>
          <div className="field">
            <label htmlFor="description">Short note (members see it)</label>
            <input id="description" name="description" defaultValue={coupon?.description ?? ""} placeholder="e.g. Launch offer" maxLength={140} />
          </div>
          <div className="field">
            <label htmlFor="discount_type">Type of discount</label>
            <select id="discount_type" name="discount_type" defaultValue={coupon?.discount_type ?? "percent"}>
              <option value="percent">Percentage off the plan price</option>
              <option value="flat">Fixed amount off ({ADMIN_CURRENCY_CODE})</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="discount_value">Discount (% or {ADMIN_CURRENCY_CODE}, as chosen)</label>
            <input
              id="discount_value"
              name="discount_value"
              type="number"
              min="0.01"
              step="0.01"
              defaultValue={coupon ? (coupon.discount_type === "flat" ? toAdmin(Number(coupon.discount_value)) : Number(coupon.discount_value)) : ""}
              placeholder="e.g. 20"
              required
            />
          </div>
          <div className="field">
            <label htmlFor="max_discount">Maximum discount ({ADMIN_CURRENCY_CODE}, percentage coupons)</label>
            <input id="max_discount" name="max_discount" type="number" min="0.01" step="0.01" defaultValue={coupon?.max_discount_inr ? toAdmin(Number(coupon.max_discount_inr)) : ""} placeholder="Blank = no limit" />
            <div className="hint">Stops a big percentage from taking too much off an expensive plan.</div>
          </div>
        </div>
      </FormSection>

      <FormSection title="Who can use it" hint="Pick the kinds of account, and optionally the plans it works on.">
        <div className="adm-check-grid">
          {AUDIENCE_OPTIONS.map((a) => (
            <label className="adm-toggle-row" key={a.key}>
              <input type="checkbox" name={`aud_${a.key}`} defaultChecked={audiences.includes(a.key)} />
              <div>
                <b>{a.label}</b>
                <span>{a.hint}</span>
              </div>
            </label>
          ))}
        </div>
        <div className="field" style={{ marginTop: 14 }}>
          <label>Plans</label>
          <div className="adm-check-grid">
            {plans.map((p) => (
              <label className="adm-toggle-row" key={p.id}>
                <input type="checkbox" name="plan_ids" value={p.id} defaultChecked={coupon?.plan_ids.includes(p.id)} />
                <div>
                  <b>{p.name}</b>
                  <span>{p.audience === "creator" ? "Creator plan" : p.audience === "brand" ? "Brand plan" : p.audience === "agency" ? "Agency plan" : "All accounts"}</span>
                </div>
              </label>
            ))}
          </div>
          <div className="hint">Tick none to let the coupon work on every plan.</div>
        </div>
      </FormSection>

      <FormSection title="Limits & dates">
        <div className="adm-fields-2">
          <div className="field">
            <label htmlFor="max_redemptions">Total uses allowed</label>
            <input id="max_redemptions" name="max_redemptions" type="number" min="1" step="1" defaultValue={coupon?.max_redemptions ?? ""} placeholder="Blank = unlimited" />
          </div>
          <div className="field">
            <label htmlFor="per_user_limit">Uses per person</label>
            <input id="per_user_limit" name="per_user_limit" type="number" min="1" step="1" defaultValue={coupon?.per_user_limit ?? 1} />
          </div>
          <div className="field">
            <label htmlFor="starts_on">Starts on</label>
            <input id="starts_on" name="starts_on" type="date" defaultValue={dateValue(coupon?.starts_at)} />
            <div className="hint">Blank = valid from now.</div>
          </div>
          <div className="field">
            <label htmlFor="expires_on">Last day to use it</label>
            <input id="expires_on" name="expires_on" type="date" defaultValue={dateValue(coupon?.expires_at)} />
            <div className="hint">Blank = never expires.</div>
          </div>
        </div>
        <label className="adm-toggle-row">
          <input type="checkbox" name="active" defaultChecked={coupon ? coupon.active : true} />
          <div>
            <b>Active</b>
            <span>Paused coupons are rejected at checkout. Purchases already made keep their discount.</span>
          </div>
        </label>
      </FormSection>
    </>
  );
}
