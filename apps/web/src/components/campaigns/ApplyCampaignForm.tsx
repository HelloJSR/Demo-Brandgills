"use client";

import { useActionState } from "react";
import { applyToCampaign, type ActionState } from "@/lib/actions/applications";
import { AiTextarea } from "@/components/ai/AiTextarea";

export function ApplyCampaignForm({ campaignId, currencySymbol }: { campaignId: string; currencySymbol: string }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(applyToCampaign, undefined);

  return (
    <form action={formAction} className="card">
      {state?.error && <div className="auth-error">{state.error}</div>}
      <input type="hidden" name="campaign_id" value={campaignId} />

      <div className="field">
        <label htmlFor="quote">Your Quote ({currencySymbol.trim()}) — optional</label>
        <input id="quote" name="quote" type="number" min="0" placeholder="Leave blank to accept the listed payout" />
        <div className="hint">Only fill this in if you want to counter-propose a different rate.</div>
      </div>

      <div className="field">
        <label htmlFor="notes">Pitch / Message to the Brand</label>
        <AiTextarea id="notes" name="notes" placeholder="Why you're a good fit for this collaboration, past relevant work, availability…" rows={5} />
      </div>

      <button className="btn btn-gold btn-block" type="submit" disabled={pending}>
        {pending ? "Submitting…" : "Submit Application"}
      </button>
    </form>
  );
}
