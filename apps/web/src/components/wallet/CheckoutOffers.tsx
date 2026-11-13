"use client";

import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import type { CheckoutOffer } from "@/lib/coupons";

// The coupons the admin shows at checkout (Admin → Membership Coupons → "Show
// at checkout"), in the membership "Review your order" popup. Three at first,
// the rest behind "See more". Apply prices the order again on the server.
export function CheckoutOffers({
  offers,
  applied,
  busy,
  onApply,
}: {
  offers: CheckoutOffer[];
  /** The coupon on the order now, if any. */
  applied?: string;
  busy?: boolean;
  /** A code to apply, or undefined to take the coupon off. */
  onApply: (code: string | undefined) => void;
}) {
  const [all, setAll] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const best = offers.find((o) => o.best);
  const shown = all ? offers : offers.slice(0, 3);

  const copy = (code: string) => {
    void navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(code);
    window.setTimeout(() => setCopied((c) => (c === code ? null : c)), 1500);
  };

  return (
    <div className="pay-offers">
      <div className="pay-offers-head">
        <h4>Available offers</h4>
        <span>{offers.filter((o) => o.usable).length} available</span>
        {best && applied !== best.code && (
          <button type="button" disabled={busy} onClick={() => onApply(best.code)}>
            Apply best offer
          </button>
        )}
      </div>
      <div className="pay-offer-list">
        {shown.map((o) => {
          const on = applied === o.code;
          return (
            <div key={o.code} className={`pay-offer${on ? " on" : ""}${o.usable ? "" : " off"}`}>
              <div className="pay-offer-stub">
                <b>{o.big}</b>
                <span>OFF</span>
              </div>
              <div className="pay-offer-mid">
                <div className="pay-offer-top">
                  <h5>{o.title}</h5>
                  {o.best && <span className="pay-offer-flag">Best value</span>}
                  {o.usable && o.endsSoon && <span className="pay-offer-flag soon">{o.endsSoon}</span>}
                </div>
                <div className="pay-offer-meta">{o.facts.join(" · ")}</div>
                <div className="pay-offer-code">
                  <code>{o.code}</code>
                  <button type="button" onClick={() => copy(o.code)}>
                    {copied === o.code ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
              <div className="pay-offer-side">
                {o.usable ? (
                  <>
                    <span className="pay-offer-save">Save {o.save}</span>
                    <button type="button" className="pay-offer-apply" disabled={busy} aria-pressed={on} onClick={() => onApply(on ? undefined : o.code)}>
                      {on ? (
                        <>
                          <Icon name="check" size={13} /> Applied
                        </>
                      ) : (
                        "Apply"
                      )}
                    </button>
                  </>
                ) : (
                  <span className="pay-offer-why">{o.reason}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {offers.length > 3 && (
        <button type="button" className="pay-offers-more" onClick={() => setAll((x) => !x)}>
          {all ? "Show fewer offers" : `See ${offers.length - 3} more offer${offers.length - 3 === 1 ? "" : "s"}`}
        </button>
      )}
    </div>
  );
}
