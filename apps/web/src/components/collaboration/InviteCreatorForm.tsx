"use client";

import { useActionState } from "react";
import { createCollaboration, type ActionState } from "@/lib/actions/collaboration";
import { DatePicker } from "@/components/ui/DatePicker";
import { UNLOCK_CREATOR_CREDITS } from "@brandgills/shared";

export function InviteCreatorForm({ availableCredits, defaultUsername }: { availableCredits: number; defaultUsername?: string }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(createCollaboration, undefined);

  return (
    <form action={formAction} className="card" style={{ maxWidth: 680 }}>
      {state?.error && <div className="auth-error">{state.error}</div>}

      <div className="alert-banner info mb-16">
        <div className="ab-title">First collaboration with a new creator costs {UNLOCK_CREATOR_CREDITS} credits</div>
        You have {availableCredits} credits available. Working with the same creator again is free.
      </div>

      <div className="field">
        <label htmlFor="creator_username">
          Creator Username <span className="req">*</span>
        </label>
        <input id="creator_username" name="creator_username" type="text" placeholder="@ananya.creates" defaultValue={defaultUsername} required />
        <div className="hint">Ask the creator for their BrandGills username, or find it on their media kit link.</div>
      </div>

      <div className="input-row">
        <div className="field">
          <label htmlFor="platform">Platform</label>
          <input id="platform" name="platform" type="text" placeholder="Instagram" />
        </div>
        <div className="field">
          <label htmlFor="amount">
            Offer Amount (₹) <span className="req">*</span>
          </label>
          <input id="amount" name="amount" type="number" min="0" placeholder="15000" required />
        </div>
      </div>

      <div className="field">
        <label htmlFor="deadline">Deadline</label>
        <DatePicker id="deadline" name="deadline" />
      </div>

      <div className="field">
        <label htmlFor="deliverables_text">Deliverables</label>
        <textarea id="deliverables_text" name="deliverables_text" placeholder="1 Instagram Reel + 2 Story frames" />
      </div>
      <div className="input-row">
        <div className="field">
          <label htmlFor="payment_terms">Payment Terms</label>
          <input id="payment_terms" name="payment_terms" type="text" placeholder="100% on approval, held in escrow" />
        </div>
        <div className="field">
          <label htmlFor="usage_rights">Usage Rights</label>
          <input id="usage_rights" name="usage_rights" type="text" placeholder="Organic use, 6 months" />
        </div>
      </div>

      <div className="field">
        <label htmlFor="message">Message to the Creator</label>
        <textarea id="message" name="message" placeholder="Introduce yourself and the campaign" />
      </div>

      <button className="btn btn-gold" type="submit" disabled={pending}>
        {pending ? "Sending…" : "Send Invitation"}
      </button>
    </form>
  );
}
