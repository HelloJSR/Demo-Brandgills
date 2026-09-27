"use client";

import { useActionState, useState } from "react";
import { saveSalesPayout, type SalesActionState } from "@/lib/actions/sales";
import type { Profile } from "@brandgills/shared";

type Method = "upi" | "bank" | "iban";

/** Where the admin pays this member's approved commissions. */
export function SalesPayoutForm({ profile }: { profile: Profile }) {
  const [state, action, pending] = useActionState<SalesActionState, FormData>(saveSalesPayout, undefined);
  const inIndia = (profile.country ?? "IN") === "IN";
  const [method, setMethod] = useState<Method>(profile.payout_method ?? (inIndia ? "upi" : "iban"));

  return (
    <form action={action}>
      {state?.error && <div className="auth-error mb-8">{state.error}</div>}
      {state?.success && <div className="dl-success">{state.success}</div>}
      <div className="field">
        <label htmlFor="payout_method">Payout method</label>
        <select id="payout_method" name="payout_method" value={method} onChange={(e) => setMethod(e.target.value as Method)}>
          {(inIndia || method === "upi") && <option value="upi">UPI</option>}
          {(inIndia || method === "bank") && <option value="bank">Bank account (India · IFSC)</option>}
          <option value="iban">International bank (IBAN / SWIFT)</option>
        </select>
      </div>
      {method === "upi" && (
        <div className="field">
          <label htmlFor="payout_upi_id">UPI ID</label>
          <input id="payout_upi_id" name="payout_upi_id" defaultValue={profile.payout_upi_id ?? ""} placeholder="name@bank" />
        </div>
      )}
      {method === "bank" && (
        <div className="input-row">
          <div className="field">
            <label htmlFor="payout_bank_holder_name">Account holder</label>
            <input id="payout_bank_holder_name" name="payout_bank_holder_name" defaultValue={profile.payout_bank_holder_name ?? ""} />
          </div>
          <div className="field">
            <label htmlFor="payout_bank_account">Account number</label>
            <input id="payout_bank_account" name="payout_bank_account" defaultValue={profile.payout_bank_account ?? ""} />
          </div>
          <div className="field">
            <label htmlFor="payout_bank_ifsc">IFSC</label>
            <input id="payout_bank_ifsc" name="payout_bank_ifsc" defaultValue={profile.payout_bank_ifsc ?? ""} />
          </div>
        </div>
      )}
      {method === "iban" && (
        <>
          <div className="input-row">
            <div className="field">
              <label htmlFor="payout_bank_holder_name">Account holder</label>
              <input id="payout_bank_holder_name" name="payout_bank_holder_name" defaultValue={profile.payout_bank_holder_name ?? ""} />
            </div>
            <div className="field">
              <label htmlFor="payout_bank_name">Bank name</label>
              <input id="payout_bank_name" name="payout_bank_name" defaultValue={profile.payout_bank_name ?? ""} />
            </div>
          </div>
          <div className="input-row">
            <div className="field">
              <label htmlFor="payout_iban">IBAN</label>
              <input id="payout_iban" name="payout_iban" defaultValue={profile.payout_iban ?? ""} placeholder="AE07 0331 2345 6789 0123 456" />
            </div>
            <div className="field">
              <label htmlFor="payout_swift">SWIFT / BIC (optional)</label>
              <input id="payout_swift" name="payout_swift" defaultValue={profile.payout_swift ?? ""} />
            </div>
          </div>
        </>
      )}
      <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>
        {pending ? "Saving…" : "Save payout details"}
      </button>
    </form>
  );
}
