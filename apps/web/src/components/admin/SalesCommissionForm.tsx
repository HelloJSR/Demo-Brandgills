"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormSection } from "@/components/admin/AdminFormPage";
import { Icon } from "@/components/icons/Icon";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { MAX_OVERRIDE_LEVELS } from "@brandgills/shared";

const EXAMPLE_SALE = 1000;
const NAMES = ["D", "C", "B", "A", "Z", "Y"];

// Direct % + team override levels, with a worked example that updates as
// the admin types — so "who gets what when D sells" is always visible.
export function SalesCommissionForm({
  action,
  directPct,
  overridePcts,
  referralDiscountPct,
  more,
  currency,
  redirectTo,
  cancelHref,
}: {
  action: (prev: AdminActionState, formData: FormData) => Promise<AdminActionState>;
  directPct: number;
  overridePcts: number[];
  referralDiscountPct: number;
  /** Discount type and fixed amount, referral cookie, recurring commission and the stay-active rule (amounts in the admin currency). */
  more: { discountType: "percent" | "fixed"; discountFixed: number; cookieDays: number; recurringPct: number; inactiveDays: number; inactiveMinSale: number };
  currency: string;
  redirectTo?: string;
  cancelHref?: string;
}) {
  const [state, formAction, pending] = useActionState<AdminActionState, FormData>(action, undefined);
  const [direct, setDirect] = useState(String(directPct));
  const [levels, setLevels] = useState<string[]>(overridePcts.map(String));
  const [discountType, setDiscountType] = useState(more.discountType);
  const [inactiveDays, setInactiveDays] = useState(String(more.inactiveDays));
  const router = useRouter();
  useEffect(() => {
    if (state?.success && redirectTo) router.push(redirectTo);
  }, [state, redirectTo, router]);

  const parsed = levels.map((v) => Number(v) || 0);
  const total = (Number(direct) || 0) + parsed.reduce((s, v) => s + v, 0);
  const chain = NAMES.slice(0, levels.length + 2); // seller + configured levels + one who earns nothing

  return (
    <form action={formAction} className="sales-comm-form">
      <FormSection title="Direct commission" hint="What the member who made the sale earns.">
      <div className="field">
        <label>Direct commission — the member who made the sale (%)</label>
        <input name="default_commission_pct" type="number" min="0" max="100" step="0.1" value={direct} onChange={(e) => setDirect(e.target.value)} />
        <div className="hint">Default for everyone; a member&apos;s own rate (set on their edit page) replaces it.</div>
      </div>
      </FormSection>

      <FormSection title="Team commission" hint="Sponsors above the seller each earn a % of the sale amount.">
      <div className="field">
        <label>Team commission levels (% of the sale amount)</label>
        <div className="sales-level-list">
          {levels.map((v, i) => (
            <div className="sales-level-row" key={i}>
              <span className="sales-level-tag">Level {i + 1}</span>
              <span className="sales-level-desc">{i === 0 ? "Seller's sponsor" : `${"Sponsor's ".repeat(i)}sponsor`}</span>
              <input
                name={`override_${i + 1}`}
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={v}
                onChange={(e) => setLevels((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
                required
              />
              <span className="text-sm">%</span>
              {i === levels.length - 1 && (
                <button type="button" className="icon-btn" aria-label="Remove level" onClick={() => setLevels((prev) => prev.slice(0, -1))}>
                  <Icon name="trash" size={14} />
                </button>
              )}
            </div>
          ))}
          {levels.length === 0 && <div className="text-sm text-muted">No team levels — only the seller earns.</div>}
        </div>
        {levels.length < MAX_OVERRIDE_LEVELS && (
          <button type="button" className="btn btn-secondary btn-sm mt-8" onClick={() => setLevels((prev) => [...prev, "0"])}>
            <Icon name="plus" size={13} /> Add level
          </button>
        )}
      </div>
      </FormSection>

      <FormSection title="Referral discount" hint="What a client saves when they sign up with a sales member's referral code. A member can have their own discount (Team Members → the member).">
      <div className="field">
        <label>Discount type</label>
        <div className="radio-card-group is-two">
          {(["percent", "fixed"] as const).map((t) => (
            <label className="radio-card" key={t}>
              <input type="radio" name="referral_discount_type" value={t} checked={discountType === t} onChange={() => setDiscountType(t)} />
              <div className="rc-row">
                <div className="rc-icon">
                  <Icon name={t === "percent" ? "target" : "dirham"} size={17} />
                </div>
                <div>
                  <div className="rc-title">{t === "percent" ? "Percentage (%)" : `Fixed amount (${currency})`}</div>
                  <div className="rc-sub">{t === "percent" ? "e.g. 10% off the first membership" : `e.g. ${currency} 50 off the first membership`}</div>
                </div>
              </div>
            </label>
          ))}
        </div>
      </div>
      {discountType === "percent" ? (
        <div className="field">
          <label htmlFor="referral_discount_pct">Discount on the client&apos;s first paid membership (%)</label>
          <input id="referral_discount_pct" name="referral_discount_pct" type="number" min="0" max="90" step="0.5" defaultValue={referralDiscountPct} />
          <input type="hidden" name="referral_discount_fixed" value={more.discountFixed} />
        </div>
      ) : (
        <div className="field">
          <label htmlFor="referral_discount_fixed">Discount on the client&apos;s first paid membership ({currency})</label>
          <input id="referral_discount_fixed" name="referral_discount_fixed" type="number" min="0" step="1" defaultValue={more.discountFixed} />
          <input type="hidden" name="referral_discount_pct" value={referralDiscountPct} />
        </div>
      )}
      <div className="hint">Applied once, at checkout, for creators, brands and agencies who joined with a referral code. 0 turns it off. The seller&apos;s commission is worked out on the discounted price.</div>
      </FormSection>

      <FormSection title="Recurring commission" hint="Monthly and yearly plans renew. Each time a client the member brought in renews, the member earns this % of the renewal, as long as they stay active.">
      <div className="field">
        <label htmlFor="recurring_commission_pct">Commission on every renewal (%)</label>
        <input id="recurring_commission_pct" name="recurring_commission_pct" type="number" min="0" max="100" step="0.1" defaultValue={more.recurringPct} />
        <div className="hint">The first payment earns the direct commission above; renewals earn this. 0 turns recurring commission off. Recurring on-site sales reported by members use the same %.</div>
      </div>
      </FormSection>

      <FormSection title="Staying active" hint="A member keeps earning recurring commission only while they keep bringing in new direct sales.">
      <div className="field">
        <label htmlFor="inactive_after_days">A member must make a new direct sale every</label>
        <select id="inactive_after_days" name="inactive_after_days" value={inactiveDays} onChange={(e) => setInactiveDays(e.target.value)}>
          <option value="0">Off: everyone stays active</option>
          <option value="30">30 days</option>
          <option value="60">60 days</option>
          <option value="90">90 days</option>
        </select>
      </div>
      {inactiveDays !== "0" && (
        <div className="field">
          <label htmlFor="inactive_min_sale">Minimum new sales in that time ({currency}, optional)</label>
          <input id="inactive_min_sale" name="inactive_min_sale" type="number" min="0" step="1" defaultValue={more.inactiveMinSale} />
          <div className="hint">0 = any one new sale is enough. Renewals don&apos;t count; only new clients and new on-site sales. An inactive member keeps their first-sale commissions but earns nothing on renewals until they make the next sale.</div>
        </div>
      )}
      {inactiveDays === "0" && <input type="hidden" name="inactive_min_sale" value={more.inactiveMinSale} />}
      </FormSection>

      <FormSection title="Referral link" hint="When someone opens a member's link or QR code, their device remembers the code for this long, so it's filled in even if they sign up later.">
      <div className="field">
        <label htmlFor="referral_cookie_days">Remember the referral code for (days)</label>
        <input id="referral_cookie_days" name="referral_cookie_days" type="number" min="1" max="365" step="1" defaultValue={more.cookieDays} />
        <div className="hint">Saved in a cookie on the visitor&apos;s phone or computer. If they sign up within this many days, the member gets the client.</div>
      </div>
      </FormSection>

      <FormSection title="Preview" hint="Updates as you type.">
      <div className="sales-example">
        <div className="sales-example-title">
          <Icon name="info" size={13} /> Example: {chain[0]} sells {currency} {EXAMPLE_SALE.toLocaleString("en-US")}
        </div>
        <div className="sales-chain">
          {chain.map((name, i) => {
            const pct = i === 0 ? Number(direct) || 0 : i <= levels.length ? parsed[i - 1] : 0;
            const role = i === 0 ? "made the sale" : i <= levels.length ? `Level ${i}` : "beyond the last level";
            return (
              <div className={`sales-chain-node${pct > 0 ? " earns" : ""}`} key={name}>
                <b>{name}</b>
                <span>{role}</span>
                <strong>
                  {currency} {((EXAMPLE_SALE * pct) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}
                </strong>
                <small>{pct}%</small>
              </div>
            );
          })}
        </div>
        <div className="text-xs text-muted mt-8">
          {chain
            .slice(1)
            .reverse()
            .join(" → ")}{" "}
          → {chain[0]}: each member joined under the one before. Total paid out: <b>{total}%</b> of the sale.
        </div>
        {total > 100 && <div className="admin-form-msg error mt-8">Total can&apos;t be more than 100%.</div>}
      </div>
      </FormSection>

      <div className="adm-form-actions">
        <div className="adm-form-status">
          {state?.error && <span className="admin-form-msg error">{state.error}</span>}
          {state?.success && <span className="admin-form-msg success">{state.success}</span>}
        </div>
        {cancelHref && (
          <Link href={cancelHref} className="btn btn-secondary">
            Cancel
          </Link>
        )}
        <button type="submit" className="btn btn-gold" disabled={pending || total > 100}>
          {pending ? "Saving…" : "Save commission rules"}
        </button>
      </div>
    </form>
  );
}
