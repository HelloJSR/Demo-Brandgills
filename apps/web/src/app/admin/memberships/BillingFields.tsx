"use client";

import { useState } from "react";

// Admin → Membership Plans → plan form → Pricing. The admin ticks how members
// can pay (Monthly, Quarterly, Yearly: one, two or all three) and types an
// actual price and, if the option is on offer, a discount price for each.
// Members see the actual price struck through and pay the discount price.
// Field names are read by saveMembershipPlan (actions.ts).

type Key = "monthly" | "quarterly" | "yearly";
const PERIODS: { key: Key; label: string; days: number; months: number }[] = [
  { key: "monthly", label: "Monthly", days: 30, months: 1 },
  { key: "quarterly", label: "Quarterly", days: 90, months: 3 },
  { key: "yearly", label: "Yearly", days: 365, months: 12 },
];

export interface BillingInitial {
  /** Actual price per period in the admin currency; missing = not ticked. */
  prices: Partial<Record<Key, number>>;
  /** Discount price per period in the admin currency; missing = no discount. */
  offers: Partial<Record<Key, number>>;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const str = (n: number | undefined) => (n !== undefined ? String(n) : "");

export function BillingFields({ initial, currency }: { initial: BillingInitial; currency: string }) {
  const [on, setOn] = useState<Record<Key, boolean>>({
    monthly: initial.prices.monthly !== undefined,
    quarterly: initial.prices.quarterly !== undefined,
    yearly: initial.prices.yearly !== undefined,
  });
  const [price, setPrice] = useState<Record<Key, string>>({ monthly: str(initial.prices.monthly), quarterly: str(initial.prices.quarterly), yearly: str(initial.prices.yearly) });
  const [offer, setOffer] = useState<Record<Key, string>>({ monthly: str(initial.offers.monthly), quarterly: str(initial.offers.quarterly), yearly: str(initial.offers.yearly) });

  const money = (n: number) => {
    const v = round2(n);
    const whole = Number.isInteger(v);
    return `${currency} ${v.toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
  };
  const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
  /** What members pay for an option: the discount price when it is valid, else the actual price. */
  const pays = (k: Key) => {
    const list = num(price[k]);
    const o = num(offer[k]);
    return o >= 0 && o < list ? o : list;
  };
  const ticked = PERIODS.filter((p) => on[p.key]);
  const base = ticked.find((p) => pays(p.key) > 0);
  const noneTicked = ticked.length === 0;

  return (
    <div className="pbf">
      <div className="field">
        <span className="pbf-lbl">Billing options</span>
        <p className="pbf-sub">Tick how members can pay for this plan and set each option&apos;s actual price. Add a discount price to put an option on offer: members see the actual price struck through and pay the discount price. Leave it empty for no discount.</p>
        <div className="pbf-rows">
          <div className="pbf-row pbf-head" aria-hidden="true">
            <span>Option</span>
            <span>Actual price</span>
            <span>Discount price</span>
            <span />
          </div>
          {PERIODS.map((p) => {
            const list = num(price[p.key]);
            const o = num(offer[p.key]);
            const hasOffer = !Number.isNaN(o);
            const offerBad = on[p.key] && hasOffer && list >= 0 && !(o >= 0 && o < list);
            const paid = pays(p.key);
            const off = hasOffer && !offerBad && list > 0 ? Math.round((1 - o / list) * 100) : null;
            const perMonth = paid > 0 && p.months > 1 ? paid / p.months : null;
            const save = base && base.key !== p.key && paid > 0 && p.days > base.days ? Math.round((1 - paid / ((pays(base.key) / base.days) * p.days)) * 100) : null;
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
                    placeholder={on[p.key] ? "Actual price" : "Not offered"}
                    aria-label={`${p.label} actual price (${currency})`}
                  />
                </div>
                <div className={`pbf-price${offerBad ? " bad" : ""}`}>
                  <span className="pbf-cur">{currency}</span>
                  <input
                    type="number"
                    name={`offer_${p.key}`}
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={offer[p.key]}
                    onChange={(e) => setOffer({ ...offer, [p.key]: e.target.value })}
                    disabled={!on[p.key]}
                    placeholder={on[p.key] ? "No discount" : "—"}
                    aria-label={`${p.label} discount price (${currency})`}
                    aria-invalid={offerBad || undefined}
                  />
                </div>
                <span className="pbf-note">
                  {on[p.key] && offerBad ? <span className="pbf-bad">Must be lower than the actual price</span> : null}
                  {on[p.key] && !offerBad && off !== null && off > 0 ? (
                    <span className="pbf-was">
                      <s>{money(list)}</s> <b>{money(o)}</b> <em>{off}% off</em>
                    </span>
                  ) : null}
                  {on[p.key] && perMonth !== null ? <span>{money(perMonth)} a month</span> : null}
                  {on[p.key] && save !== null && save > 0 ? <em>Saves {save}% vs {base!.label.toLowerCase()}</em> : null}
                </span>
              </div>
            );
          })}
        </div>
        {noneTicked && <span className="pbf-warn">Tick at least one billing option.</span>}
      </div>
    </div>
  );
}
