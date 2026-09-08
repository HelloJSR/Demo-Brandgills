"use client";

import { useActionState } from "react";
import { submitDeliverable, type ActionState } from "@/lib/actions/collaboration";

export function SubmitDeliverableForm({ collaborationId }: { collaborationId: string }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(submitDeliverable, undefined);

  return (
    <form action={formAction} className="card" style={{ maxWidth: 640 }}>
      <input type="hidden" name="collaboration_id" value={collaborationId} />
      {state?.error && <div className="auth-error">{state.error}</div>}
      <div className="field">
        <label htmlFor="type">
          Deliverable Type <span className="req">*</span>
        </label>
        <input id="type" name="type" type="text" placeholder="Instagram Reel, YouTube Video, TikTok…" required />
      </div>
      <div className="field">
        <label htmlFor="submission_url">
          Link to Content <span className="req">*</span>
        </label>
        <input id="submission_url" name="submission_url" type="url" placeholder="https://instagram.com/p/…" required />
        <div className="hint">Link to the live post, or a preview/draft if it isn&apos;t posted yet.</div>
      </div>
      <div className="field">
        <label htmlFor="notes">Notes for the Brand</label>
        <textarea id="notes" name="notes" placeholder="Anything the brand should know about this submission" />
      </div>
      <button className="btn btn-gold" type="submit" disabled={pending}>
        {pending ? "Submitting…" : "Submit for Review"}
      </button>
    </form>
  );
}
