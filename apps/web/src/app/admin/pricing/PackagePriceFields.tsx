"use client";

import { useState } from "react";

// Admin → Credits & Commission → package form: the actual price and an optional
// discount, typed as the discount price or as % off. Members see the actual
// price struck through and pay the discount price. Read by saveCreditPackage.

export type PackageDiscountType = "none" | "price" | "pct";

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The price members pay for an actual price and a discount; NaN when the discount isn't valid. */
export function discountedPrice(actual: number, type: PackageDiscountType, value: string): number {
  const v = value.trim() === "" ? NaN : Number(value);
  if (type === "none" || Number.isNaN(v)) return actual;
  if (type === "pct") return v > 0 && v < 100 ? round2(actual * (1 - v / 100)) : NaN;
  return v >= 0 && v < actual ? v : NaN;
}

export function PackagePriceFields({ actual, type, value, currency }: { actual: number | null; type: PackageDiscountType; value: string; currency: string }) {
  const [price, setPrice] = useState(actual !== null ? String(actual) : "");
  const [dType, setDType] = useState<PackageDiscountType>(type);
  const [dValue, setDValue] = useState(value);
  const list = price.trim() === "" ? NaN : Number(price);
  const pays = discountedPrice(list, dType, dValue);
  const bad = dType !== "none" && dValue.trim() !== "" && list >= 0 && Number.isNaN(pays);
  const money = (n: number) => `${currency} ${round2(n).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

  return (
    <>
      <div className="field">
        <label htmlFor="price">Actual price ({currency})</label>
        <input id="price" name="price" type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} required />
      </div>
      <div className="field pkd-field">
        <label>Discount</label>
        <div className="pkd">
          <div className="pkd-seg" role="group" aria-label="Discount">
            {(
              [
                ["none", "No discount"],
                ["price", "Discount price"],
                ["pct", "% off"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" className={dType === k ? "active" : ""} aria-pressed={dType === k} onClick={() => setDType(k)}>
                {label}
              </button>
            ))}
          </div>
          <input type="hidden" name="discount_type" value={dType} />
          {dType !== "none" && (
            <div className={`pbf-price pkd-val${bad ? " bad" : ""}`}>
              <span className="pbf-cur">{dType === "pct" ? "%" : currency}</span>
              <input
                type="number"
                name="discount_value"
                min="0"
                max={dType === "pct" ? 99.99 : undefined}
                step="0.01"
                inputMode="decimal"
                value={dValue}
                onChange={(e) => setDValue(e.target.value)}
                required
                placeholder={dType === "pct" ? "e.g. 20" : "e.g. 399"}
                aria-label={dType === "pct" ? "Discount (% off)" : `Discount price (${currency})`}
                aria-invalid={bad || undefined}
              />
            </div>
          )}
        </div>
        {bad ? (
          <div className="hint pkd-bad">{dType === "pct" ? "Enter a % between 0 and 100." : "The discount price has to be lower than the actual price."}</div>
        ) : dType !== "none" && list > 0 && pays < list ? (
          <div className="hint pkd-preview">
            Members see <s>{money(list)}</s> <b>{money(pays)}</b> <em>{Math.round((1 - pays / list) * 100)}% off</em>
          </div>
        ) : (
          <div className="hint">Members see the actual price struck through and pay the discount price.</div>
        )}
      </div>
    </>
  );
}
