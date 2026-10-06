"use client";

import { useActionState, useState } from "react";
import { closeDealByCreator, type ActionState } from "@/lib/actions/collaboration";

/**
 * Creator: close a finalized deal before the content is approved. When the
 * brand has already secured the funds, they are refunded to the brand's wallet.
 */
export function CloseDealForm({ collaborationId, fundsSecured }: { collaborationId: string; fundsSecured: boolean }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(closeDealByCreator, undefined);
  const [open, setOpen] = useState(false);

  if (state?.success) return <div className="badge badge-neutral mt-16">{state.success}</div>;

  if (!open) {
    return (
      <div className="mt-16">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>
          Close this deal
        </button>
      </div>
    );
  }

  return (
    <form action={formAction} className="agr-reject-box mt-16">
      <input type="hidden" name="collaboration_id" value={collaborationId} />
      {state?.error && <div className="auth-error mb-8">{state.error}</div>}
      <label htmlFor="close_reason" className="text-sm text-muted" style={{ display: "block", marginBottom: 6 }}>
        Why are you closing this deal? The brand will see this.
      </label>
      <textarea id="close_reason" name="reason" rows={3} required placeholder="e.g. I can no longer deliver within the agreed dates." />
      <p className="text-sm text-muted" style={{ margin: "8px 0" }}>
        {fundsSecured
          ? "The brand's secured funds for this deal will be refunded to their wallet."
          : "No funds have been secured yet, so nothing needs to be refunded."}{" "}
        This can&apos;t be undone.
      </p>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>
          Keep deal
        </button>
        <button type="submit" className="btn btn-danger btn-sm" disabled={pending}>
          {pending ? "Closing…" : "Confirm close"}
        </button>
      </div>
    </form>
  );
}
