"use client";

import { useActionState, useState } from "react";
import { cancelCollaborationByBrand, closeDealByCreator, requestCollaborationCancel, type ActionState } from "@/lib/actions/collaboration";
import { Icon } from "@/components/icons/Icon";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

/**
 * Cancelling a collaboration, always with a reason:
 *  - "creator" / "brand": before the brand secures the payment, either side cancels straight away;
 *  - "request": after the payment is secured, the creator can only ask BrandGills (a support ticket).
 */
export function CancelCollabForm({ collaborationId, mode, otherParty }: { collaborationId: string; mode: "creator" | "brand" | "request"; otherParty: string }) {
  const action = mode === "brand" ? cancelCollaborationByBrand : mode === "request" ? requestCollaborationCancel : closeDealByCreator;
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, undefined);
  const [open, setOpen] = useState(false);
  const request = mode === "request";

  if (state?.success) return <div className={`badge ${request ? "badge-info" : "badge-neutral"} mt-16`}>{state.success}</div>;

  if (!open) {
    return (
      <div className="mt-16 cancel-collab-start">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>
          <Icon name={request ? "flag" : "close"} size={13} /> {request ? "Request cancellation" : "Cancel collaboration"}
        </button>
        {request && <span className="text-xs text-muted">The payment is secured, so only BrandGills can cancel now, in an emergency.</span>}
      </div>
    );
  }

  return (
    <form action={formAction} className="agr-reject-box mt-16">
      <input type="hidden" name="collaboration_id" value={collaborationId} />
      {state?.error && <div className="auth-error mb-8">{state.error}</div>}
      <label htmlFor="cancel_reason" className="text-sm" style={{ display: "block", marginBottom: 6, fontWeight: 600 }}>
        {request ? "What happened? Our support team reads this." : `Why are you cancelling? ${otherParty} will see this.`} <span className="req">*</span>
      </label>
      <textarea
        id="cancel_reason"
        name="reason"
        rows={3}
        required
        minLength={request ? 10 : 5}
        placeholder={request ? "e.g. A family emergency means I can't shoot before the deadline." : mode === "brand" ? "e.g. The campaign dates changed and we can't host the visit." : "e.g. I can no longer deliver within the agreed dates."}
      />
      <FieldSuggest kind="cancel_reason" />
      <p className="text-sm text-muted" style={{ margin: "8px 0" }}>
        {request
          ? "This opens a support ticket. Nothing is cancelled until the team reviews it and decides on the payment; you'll be told in the ticket."
          : "No payment has been secured yet, so nothing needs refunding. This can't be undone."}
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>
          Keep collaboration
        </button>
        <button type="submit" className={`btn btn-sm ${request ? "btn-gold" : "btn-danger"}`} disabled={pending}>
          {pending ? (request ? "Sending…" : "Cancelling…") : request ? "Send request to BrandGills" : "Cancel collaboration"}
        </button>
      </div>
    </form>
  );
}
