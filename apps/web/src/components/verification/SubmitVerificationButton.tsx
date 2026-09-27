"use client";

import { useActionState } from "react";
import { submitCreatorVerification, type VerificationActionState } from "@/lib/actions/verification";

export function SubmitVerificationButton({ disabled, resubmit }: { disabled: boolean; resubmit: boolean }) {
  const [state, action, pending] = useActionState<VerificationActionState, FormData>(submitCreatorVerification, undefined);
  return (
    <form action={action} className="vd-submit">
      <button type="submit" className="btn btn-gold" disabled={disabled || pending}>
        {pending ? "Submitting…" : resubmit ? "Resubmit for review" : "Submit for verification"}
      </button>
      {state?.error && <span className="vd-msg err">{state.error}</span>}
      {state?.success && <span className="vd-msg">{state.success}</span>}
    </form>
  );
}
