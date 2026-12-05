"use client";

import { useState } from "react";

// Admin → Membership Plans → plan form → Pricing. The admin ticks how members
// can pay (Monthly, Quarterly, Yearly: one, two or all three), types a price for
// each, and can put the plan on offer (a % or an amount off every price).
// Field names are read by saveMembershipPlan (actions.ts).

type Key = "monthly" | "quarterly" | "yearly";
const PERIODS: { key: Key; label: string; days: number; months: number }[] = [
  { key: "monthly", label: "Monthly", days: 30, months: 1 },
  { key: "quarterly", label: "Quarterly", days: 90, months: 3 },
  { key: "yearly", label: "Yearly", days: 365, months: 12 },
];

export interface BillingInitial {
  /** Price per period in the admin currency; missing = not ticked. */
  prices: Partial<Record<Key, number>>;
  discountType: "none" | "pct" | "amount";
  /** % or an amount in the admin currency. */
  discountValue: number | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function BillingFields({ initial, currency }: { initial: BillingInitial; currency: string }) {
  const [on, setOn] = useState<Record<Key, boolean>>({
    monthly: initial.prices.monthly !== undefined,
    quarterly: initial.prices.quarterly !== undefined,
    yearly: initial.prices.yearly !== undefined,
  });
  const [price, setPrice] = useState<Record<Key, string>>({
    monthly: initial.prices.monthly !== undefined ? String(initial.prices.monthly) : "",
    quarterly: initial.prices.quarterly !== undefined ? String(initial.prices.quarterly) : "",
    yearly: initial.prices.yearly !== undefined ? String(initial.prices.yearly) : "",
  });
  const [dType, setDType] = useState(initial.discountType);
  const [dValue, setDValue] = useState(initial.discountValue !== null ? String(initial.discountValue) : "");

  const money = (n: number) => {
    const v = round2(n);
    const whole = Number.isInteger(v);
    return `${currency} ${v.toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
  };
  const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
  const discounted = (list: number) => {
    const v = num(dValue);
    if (dType === "none" || !(v > 0) || !(list > 0)) return list;
    return round2(Math.max(0, dType === "pct" ? list * (1 - Math.min(100, v) / 100) : list - v));
  };
  const ticked = PERIODS.filter((p) => on[p.key]);
  const base = ticked.find((p) => num(price[p.key]) > 0);
  const noneTicked = ticked.length === 0;

  return (
    <div className="pbf">
      <div className="field">
        <span className="pbf-lbl">Billing options</span>
        <p className="pbf-sub">Tick how members can pay for this plan. Only ticked options are shown to members, each at its own price.</p>
        <div className="pbf-rows">
          {PERIODS.map((p) => {
            const list = num(price[p.key]);
            const perMonth = list > 0 && p.months > 1 ? discounted(list) / p.months : null;
            const save = base && base.key !== p.key && list > 0 && p.days > base.days ? Math.round((1 - list / ((num(price[base.key]) / base.days) * p.days)) * 100) : null;
            return (
              <div key={p.key} className={`pbf-row${on[p.key] ? " on" : ""}`}>
                <label className="pbf-check">
                  <input type="checkbox" name={`bill_${p.key}`} checked={on[p.key]} onChange={(e) => setOn({ ...on, [p.key]: e.target.checked })} />
                  <span>
                    <b>{p.label}</b>
                    <small>{p.days} days</small>
                  </span>
                </label>
                <div className="pbf-price">
                  <span className="pbf-cur">{currency}</span>
                  <input
                    type="number"
                    name={`price_${p.key}`}
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={price[p.key]}
                    onChange={(e) => setPrice({ ...price, [p.key]: e.target.value })}
                    disabled={!on[p.key]}
                    required={on[p.key]}
                    placeholder={on[p.key] ? "Price" : "Not offered"}
                    aria-label={`${p.label} price (${currency})`}
                  />
                </div>
                <span className="pbf-note">
                  {on[p.key] && perMonth !== null ? `${money(perMonth)} a month` : ""}
                  {on[p.key] && save !== null && save > 0 ? <em>Saves {save}% vs {base!.label.toLowerCase()}</em> : null}
                </span>
              </div>
            );
          })}
        </div>
        {noneTicked && <span className="pbf-warn">Tick at least one billing option.</span>}
      </div>

      <div className="field">
        <span className="pbf-lbl">Discount</span>
        <p className="pbf-sub">Put the plan on offer. Members see the regular price struck through and pay the offer price.</p>
        <div className="pbf-disc">
          <div className="pbf-seg" role="group" aria-label="Discount type">
            {(
              [
                ["none", "No discount"],
                ["pct", "% off"],
                ["amount", `${currency} off`],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" className={dType === k ? "active" : ""} aria-pressed={dType === k} onClick={() => setDType(k)}>
                {label}
              </button>
            ))}
          </div>
          <input type="hidden" name="discount_type" value={dType} />
          {dType !== "none" && (
            <div className="pbf-price pbf-disc-val">
              <span className="pbf-cur">{dType === "pct" ? "%" : currency}</span>
              <input
                type="number"
                name="discount_value"
                min="0"
                max={dType === "pct" ? 100 : undefined}
                step={dType === "pct" ? "1" : "0.01"}
                inputMode="decimal"
                value={dValue}
                onChange={(e) => setDValue(e.target.value)}
                required
                placeholder={dType === "pct" ? "e.g. 20" : "e.g. 50"}
                aria-label={dType === "pct" ? "Discount %" : `Discount amount (${currency})`}
              />
            </div>
          )}
        </div>
        {dType !== "none" && num(dValue) > 0 && ticked.some((p) => num(price[p.key]) > 0) && (
          <div className="pbf-preview" aria-live="polite">
            <span className="pbf-preview-h">What members see</span>
            {ticked
              .filter((p) => num(price[p.key]) > 0)
              .map((p) => {
                const list = num(price[p.key]);
                const after = discounted(list);
                const pct = Math.round((1 - after / list) * 100);
                return (
                  <div key={p.key} className="pbf-preview-row">
                    <span>{p.label}</span>
                    <s>{money(list)}</s>
                    <b>{money(after)}</b>
                    {pct > 0 && <em>{pct}% off</em>}
                  </div>
                );
              })}
          </div>
        )}
      </div>
    </div>
  );
}
