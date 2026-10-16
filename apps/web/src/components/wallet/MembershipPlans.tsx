"use client";

import { useActionState, useState, useTransition } from "react";
import { Icon } from "@/components/icons/Icon";
import { PayWithRazorpay } from "@/components/wallet/PayWithRazorpay";
import { subscribeMembership, type ActionState } from "@/lib/actions/wallet";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { previewCoupon, type CouponPreview, type PlanOffer } from "@/lib/actions/coupons";
import type { MembershipPlan } from "@brandgills/shared";

const NOT_INCLUDED = /^Not included:\s*/i;

function PlanCard({ plan, country, isCurrent, razorpay, highlights, couponCode, offer }: { plan: MembershipPlan; country: string | null; isCurrent: boolean; razorpay?: { enabled: boolean; test: boolean }; highlights: string[]; couponCode?: string; offer?: PlanOffer }) {
  // The coupon only travels with the order when it works for this plan; the server checks it again.
  const applied = offer?.ok ? couponCode : undefined;
  const [state, formAction, pending] = useActionState<ActionState, FormData>(subscribeMembership.bind(null, plan.id, applied), undefined);

  // What the plan includes: the admin's own lines first, then the quantity
  // caps and access perks worked out from the plan's access rules.
  const caps = highlights.filter((h) => /^Up to /i.test(h));
  const perks = [...plan.features, ...highlights.filter((h) => !/^Up to /i.test(h) && !NOT_INCLUDED.test(h))];
  const excluded = highlights.find((h) => NOT_INCLUDED.test(h))?.replace(NOT_INCLUDED, "");

  return (
    <div className={`mp-card${isCurrent ? " current" : ""}`}>
      <div className="mp-top">
        <span className="mp-name">{plan.name}</span>
        {isCurrent && <span className="mp-badge">Current plan</span>}
      </div>
      <div className="mp-price">
        {offer?.ok && <s className="mp-was">{fmtCurrencyLocalized(Number(plan.price_inr), country)}</s>}
        <b>{fmtCurrencyLocalized(offer?.ok ? offer.finalInr : Number(plan.price_inr), country)}</b>
        <span>/ {plan.duration_days} days</span>
      </div>
      {offer?.ok && (
        <div className="mp-coupon-line">
          <Icon name="check" size={13} /> Coupon {couponCode}: you save {fmtCurrencyLocalized(offer.discountInr, country)}
        </div>
      )}
      {offer && !offer.ok && <div className="mp-coupon-line off">{offer.error}</div>}
      {plan.credits_included > 0 && (
        <div className="mp-credits">
          <Icon name="ai" size={14} /> {plan.credits_included.toLocaleString("en-IN")} credits included
        </div>
      )}

      <ul className="mp-list">
        {caps.map((c) => (
          <li key={c} className="cap">
            <Icon name="checkCircle" size={16} />
            <span>{c}</span>
          </li>
        ))}
        {perks.map((p) => (
          <li key={p}>
            <Icon name="check" size={16} />
            <span>{p}</span>
          </li>
        ))}
        {excluded && (
          <li className="off">
            <Icon name="close" size={16} />
            <span>Not included: {excluded}</span>
          </li>
        )}
      </ul>

      <div className="mp-action">
        {state?.error && <div className="auth-error mb-8">{state.error}</div>}
        {state?.success && <div className="mp-ok">{state.success}</div>}
        {razorpay?.enabled && Number(plan.price_inr) > 0 ? (
          <PayWithRazorpay purpose="membership" reference={plan.id} coupon={applied} label={isCurrent ? "Renew plan" : "Choose plan"} />
        ) : (
          <form action={formAction}>
            <button type="submit" className="btn btn-gold btn-block" disabled={pending}>
              {pending ? "Activating…" : isCurrent ? "Renew plan" : "Choose plan"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

// Admin-defined plans (Admin → Membership Plans) for this account type.
export function MembershipPlans({
  plans,
  country,
  currentPlan,
  daysLeft,
  razorpay,
  highlights = {},
}: {
  razorpay?: { enabled: boolean; test: boolean };
  /** Plain-language perks per plan id (from the plan's access rules). */
  highlights?: Record<string, string[]>;
  plans: MembershipPlan[];
  country: string | null;
  /** Name of the active plan, or null when none is active. */
  currentPlan: string | null;
  /** Days until the active plan expires (computed on the server). */
  daysLeft: number | null;
}) {
  const active = !!currentPlan && daysLeft !== null;
  // A coupon code the member typed, checked against every plan so each card can show its own price.
  const [code, setCode] = useState("");
  const [coupon, setCoupon] = useState<Extract<CouponPreview, { ok: true }> | null>(null);
  const [couponError, setCouponError] = useState("");
  const [checking, startChecking] = useTransition();

  function applyCoupon() {
    setCouponError("");
    startChecking(async () => {
      const res = await previewCoupon(code);
      if (res.ok) setCoupon(res);
      else {
        setCoupon(null);
        setCouponError(res.error);
      }
    });
  }

  if (plans.length === 0) return null;

  return (
    <section className="mp-section">
      <div className="mp-head">
        <div>
          <h3>{active ? "Plans" : "Choose your plan"}</h3>
          <p>Pick the plan that fits your brand. It starts the moment you choose it.</p>
        </div>
        {active && (
          <span className={`badge ${daysLeft! <= 7 ? "badge-warning" : "badge-success"}`}>
            {currentPlan} · {daysLeft} day{daysLeft === 1 ? "" : "s"} left
          </span>
        )}
      </div>
      {active && daysLeft! <= 7 && <p className="text-sm mb-12">Your membership expires soon — renew to keep your benefits.</p>}
      <div className="mp-coupon">
        {coupon ? (
          <div className="mp-coupon-on">
            <Icon name="checkCircle" size={16} />
            <span>
              Coupon <b>{coupon.code}</b> applied{coupon.description ? ` · ${coupon.description}` : ""}. See the lower prices below.
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setCoupon(null);
                setCode("");
              }}
            >
              Remove
            </button>
          </div>
        ) : (
          <form
            className="mp-coupon-form"
            onSubmit={(e) => {
              e.preventDefault();
              applyCoupon();
            }}
          >
            <label htmlFor="mp_coupon">Have a coupon code?</label>
            <div>
              <input id="mp_coupon" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 24))} placeholder="Enter code" autoComplete="off" spellCheck={false} />
              <button type="submit" className="btn btn-secondary" disabled={checking || code.length < 3}>
                {checking ? "Checking…" : "Apply"}
              </button>
            </div>
            {couponError && <div className="mp-coupon-err">{couponError}</div>}
          </form>
        )}
      </div>
      <div className="mp-grid">
        {plans.map((p) => (
          <PlanCard key={p.id} plan={p} country={country} isCurrent={active && p.name === currentPlan} razorpay={razorpay} highlights={highlights[p.id] ?? []} couponCode={coupon?.code} offer={coupon?.plans[p.id]} />
        ))}
      </div>
      <p className="mp-note">
        {razorpay?.enabled
          ? razorpay.test
            ? "Test mode — card 4386 2894 0766 0153 (Indian Visa), any future date, any CVV — or UPI: success@razorpay. No real money moves."
            : "Secure checkout by Razorpay."
          : "Demo activation — no payment gateway is connected yet, so plans activate immediately."}
      </p>
    </section>
  );
}
