"use client";

import { useState } from "react";

// Admin → Membership Plans → plan form → Pricing. The admin ticks how members
// can pay (Monthly, Quarterly, Yearly and/or Custom: a number of days the admin
// sets) and types an
// actual price and, if the option is on offer, a discount for each: typed as
// the discount price or as a % off (the switch above the column). Members see
// the actual price struck through and pay the discount price.
// Field names are read by saveMembershipPlan (actions.ts).

type Key = "monthly" | "quarterly" | "yearly" | "custom";
const PERIODS: { key: Key; label: string; days: number; months: number }[] = [
  { key: "monthly", label: "Monthly", days: 30, months: 1 },
  { key: "quarterly", label: "Quarterly", days: 90, months: 3 },
  { key: "yearly", label: "Yearly", days: 365, months: 12 },
  { key: "custom", label: "Custom", days: 0, months: 0 },
];
const MAX_CUSTOM_DAYS = 1095;
const EMPTY: Record<Key, string> = { monthly: "", quarterly: "", yearly: "", custom: "" };

export interface BillingInitial {
  /** Actual price per period in the admin currency; missing = not ticked. */
  prices: Partial<Record<Key, number>>;
  /** Discount price per period in the admin currency; missing = no discount. */
  offers: Partial<Record<Key, number>>;
  /** How the admin typed the discounts: as prices, or as % off (then pct holds them). */
  mode?: "price" | "pct";
  pct?: Partial<Record<Key, number>>;
  /** How many days the Custom option lasts. */
  customDays?: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const str = (n: number | undefined) => (n !== undefined ? String(n) : "");

export function BillingFields({ initial, currency }: { initial: BillingInitial; currency: string }) {
  const [on, setOn] = useState<Record<Key, boolean>>({
    monthly: initial.prices.monthly !== undefined,
    quarterly: initial.prices.quarterly !== undefined,
    yearly: initial.prices.yearly !== undefined,
    custom: initial.prices.custom !== undefined,
  });
  const [price, setPrice] = useState<Record<Key, string>>({ monthly: str(initial.prices.monthly), quarterly: str(initial.prices.quarterly), yearly: str(initial.prices.yearly), custom: str(initial.prices.custom) });
  const [customDays, setCustomDays] = useState(str(initial.customDays));
  const [mode, setMode] = useState<"price" | "pct">(initial.mode ?? "price");
  const pctInit = initial.pct ?? {};
  const [offer, setOffer] = useState<Record<Key, string>>(
    mode === "pct"
      ? { monthly: str(pctInit.monthly), quarterly: str(pctInit.quarterly), yearly: str(pctInit.yearly), custom: str(pctInit.custom) }
      : { monthly: str(initial.offers.monthly), quarterly: str(initial.offers.quarterly), yearly: str(initial.offers.yearly), custom: str(initial.offers.custom) },
  );

  const money = (n: number) => {
    const v = round2(n);
    const whole = Number.isInteger(v);
    return `${currency} ${v.toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
  };
  const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
  // Custom: the days typed (NaN until valid); a month is 30 days.
  const cDays = Math.round(num(customDays));
  const customOk = cDays >= 1 && cDays <= MAX_CUSTOM_DAYS;
  const daysOf = (p: (typeof PERIODS)[number]) => (p.key === "custom" ? (customOk ? cDays : NaN) : p.days);
  const monthsOf = (p: (typeof PERIODS)[number]) => (p.key === "custom" ? daysOf(p) / 30 : p.months);
  /** The discount price an option's box gives: typed, or worked out from the %. NaN = none. */
  const offerPrice = (k: Key) => {
    const v = num(offer[k]);
    if (Number.isNaN(v)) return NaN;
    if (mode === "pct") return v > 0 && v < 100 ? round2(num(price[k]) * (1 - v / 100)) : -1;
    return v;
  };
  /** What members pay for an option: the discount price when it is valid, else the actual price. */
  const pays = (k: Key) => {
    const list = num(price[k]);
    const o = offerPrice(k);
    return o >= 0 && o < list ? o : list;
  };
  // Switching between price and %: carry the discounts across so nothing is lost.
  const switchMode = (next: "price" | "pct") => {
    if (next === mode) return;
    const conv: Record<Key, string> = { ...EMPTY };
    for (const p of PERIODS) {
      const list = num(price[p.key]);
      const o = offerPrice(p.key);
      if (!(list > 0) || !(o >= 0) || !(o < list)) continue;
      conv[p.key] = next === "pct" ? String(round2((1 - o / list) * 100)) : String(o);
    }
    setOffer(conv);
    setMode(next);
  };
  const ticked = PERIODS.filter((p) => on[p.key]);
  // Savings are against the shortest ticked option.
  const base = ticked.filter((p) => pays(p.key) > 0 && daysOf(p) > 0).sort((a, b) => daysOf(a) - daysOf(b))[0];
  const noneTicked = ticked.length === 0;

  return (
    <div className="pbf">
      <div className="field">
        <span className="pbf-lbl">Billing options</span>
        <p className="pbf-sub">Tick how members can pay for this plan and set each option&apos;s actual price. Custom is for any other length: type its days. Add a discount to put an option on offer, as a price or as % off: members see the actual price struck through and pay the discount price. Leave it empty for no discount.</p>
        <div className="pbf-rows">
          <div className="pbf-row pbf-head">
            <span>Option</span>
            <span>Actual price</span>
            <span className="pbf-head-disc">
              Discount
              <span className="pbf-mode" role="group" aria-label="Enter the discount as">
                <button type="button" className={mode === "price" ? "active" : ""} aria-pressed={mode === "price"} onClick={() => switchMode("price")}>
                  Price
                </button>
                <button type="button" className={mode === "pct" ? "active" : ""} aria-pressed={mode === "pct"} onClick={() => switchMode("pct")}>
                  % off
                </button>
              </span>
            </span>
            <span />
          </div>
          <input type="hidden" name="offer_mode" value={mode} />
          {PERIODS.map((p) => {
            const list = num(price[p.key]);
            const o = offerPrice(p.key);
            const hasOffer = !Number.isNaN(o);
            const offerBad = on[p.key] && hasOffer && list >= 0 && !(o >= 0 && o < list);
            const paid = pays(p.key);
            const off = hasOffer && !offerBad && list > 0 ? Math.round((1 - o / list) * 100) : null;
            const days = daysOf(p);
            const months = monthsOf(p);
            const perMonth = paid > 0 && months > 1 ? paid / months : null;
            const save = base && base.key !== p.key && paid > 0 && days > daysOf(base) ? Math.round((1 - paid / ((pays(base.key) / daysOf(base)) * days)) * 100) : null;
            const daysBad = p.key === "custom" && on.custom && customDays.trim() !== "" && !customOk;
            return (
              <div key={p.key} className={`pbf-row${on[p.key] ? " on" : ""}`}>
                <div className="pbf-opt">
                  <label className="pbf-check">
                    <input type="checkbox" name={`bill_${p.key}`} checked={on[p.key]} onChange={(e) => setOn({ ...on, [p.key]: e.target.checked })} />
                    <span>
                      <b>{p.label}</b>
                      {p.key !== "custom" && <small>{p.days} days</small>}
                    </span>
                  </label>
                  {p.key === "custom" && (
                    <div className={`pbf-days${daysBad ? " bad" : ""}`}>
                      <input
                        type="number"
                        name="custom_days"
                        min="1"
                        max={MAX_CUSTOM_DAYS}
                        step="1"
                        inputMode="numeric"
                        value={customDays}
                        onChange={(e) => setCustomDays(e.target.value)}
                        disabled={!on.custom}
                        required={on.custom}
                        placeholder="Days"
                        aria-label="Custom option length (days)"
                        aria-invalid={daysBad || undefined}
                      />
                      <span>days</span>
                    </div>
                  )}
                </div>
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
                  <span className="pbf-cur">{mode === "pct" ? "%" : currency}</span>
                  <input
                    type="number"
                    name={`offer_${p.key}`}
                    min="0"
                    max={mode === "pct" ? 99.99 : undefined}
                    step="0.01"
                    inputMode="decimal"
                    value={offer[p.key]}
                    onChange={(e) => setOffer({ ...offer, [p.key]: e.target.value })}
                    disabled={!on[p.key]}
                    placeholder={on[p.key] ? "No discount" : "—"}
                    aria-label={mode === "pct" ? `${p.label} discount (% off)` : `${p.label} discount price (${currency})`}
                    aria-invalid={offerBad || undefined}
                  />
                </div>
                <span className="pbf-note">
                  {daysBad ? <span className="pbf-bad">Days must be 1 to {MAX_CUSTOM_DAYS}</span> : null}
                  {on[p.key] && offerBad ? <span className="pbf-bad">{mode === "pct" ? "Enter a % between 0 and 100" : "Must be lower than the actual price"}</span> : null}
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
