"use client";

import { useActionState } from "react";
import { Icon } from "@/components/icons/Icon";
import { requestSalesPayout, type SalesActionState } from "@/lib/actions/sales";

/** "Request payout": what is approved and not yet requested, the fee, and what the member will receive. */
export function SalesPayoutRequestCard({
  availableLabel,
  feeLabel,
  netLabel,
  minimumLabel,
  hasMethod,
  hasPending,
  canRequest,
  note,
}: {
  availableLabel: string;
  feeLabel: string | null;
  netLabel: string;
  minimumLabel: string | null;
  hasMethod: boolean;
  hasPending: boolean;
  canRequest: boolean;
  note?: string;
}) {
  const [state, action, pending] = useActionState<SalesActionState, FormData>(requestSalesPayout, undefined);
  return (
    <section className="spr-card">
      <div className="spr-main">
        <span className="spr-icon">
          <Icon name="wallet" size={22} />
        </span>
        <div>
          <small>Available to withdraw</small>
          <b>{availableLabel}</b>
          <span>
            {feeLabel ? `Payout fee ${feeLabel} · you receive ${netLabel}` : `You receive ${netLabel}`}
            {minimumLabel ? ` · minimum ${minimumLabel}` : ""}
          </span>
        </div>
      </div>
      <form action={action} className="spr-action">
        <button type="submit" className="btn btn-gold" disabled={pending || !canRequest}>
          {pending ? "Sending…" : "Request payout"}
        </button>
        {!hasMethod && <small className="spr-hint">Add where you want to be paid in Profile &amp; Payouts first.</small>}
        {hasMethod && hasPending && <small className="spr-hint">A request is with BrandGills — you can send another once it is paid.</small>}
        {hasMethod && !hasPending && !canRequest && note && <small className="spr-hint">{note}</small>}
        {state?.error && <small className="spr-err">{state.error}</small>}
        {state?.success && <small className="spr-ok">{state.success}</small>}
      </form>
    </section>
  );
}
