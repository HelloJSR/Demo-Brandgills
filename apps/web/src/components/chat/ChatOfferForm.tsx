"use client";

import { useActionState, useEffect, useState } from "react";
import { sendChatOffer, type ActionState } from "@/lib/actions/collaboration";
import { Icon } from "@/components/icons/Icon";

export function ChatOfferForm({ collaborationId, currencySymbol }: { collaborationId: string; currencySymbol: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionState, FormData>(sendChatOffer, undefined);

  useEffect(() => {
    if (state !== undefined && !state.error) setOpen(false);
  }, [state]);

  if (!open) {
    return (
      <div className="chat-offer-toggle">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>
          <Icon name="send" size={13} /> Make an Offer
        </button>
      </div>
    );
  }

  return (
    <form action={formAction} className="chat-offer-form">
      <input type="hidden" name="collaboration_id" value={collaborationId} />
      {state?.error && <div className="auth-error">{state.error}</div>}
      <div className="chat-offer-form-row">
        <div className="field">
          <label htmlFor="offer-amount">Budget ({currencySymbol.trim()})</label>
          <input id="offer-amount" name="amount" type="number" min="1" required placeholder="e.g. 15000" />
        </div>
        <div className="field">
          <label htmlFor="offer-deadline">Deadline</label>
          <input id="offer-deadline" name="deadline" type="date" />
        </div>
      </div>
      <div className="field">
        <label htmlFor="offer-deliverables">Deliverables</label>
        <input id="offer-deliverables" name="deliverables" type="text" required placeholder="e.g. 1 Reel + 3 Story mentions" />
      </div>
      <div className="chat-offer-form-actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>
          {pending ? "Sending…" : "Send Offer"}
        </button>
      </div>
    </form>
  );
}
