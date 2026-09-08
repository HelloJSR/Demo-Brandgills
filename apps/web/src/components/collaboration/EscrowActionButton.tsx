"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/actions/collaboration";

export function EscrowActionButton({
  action,
  label,
  pendingLabel,
  className,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  label: string;
  pendingLabel: string;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, undefined);
  return (
    <form action={formAction}>
      {state?.error && (
        <div className="auth-error" style={{ marginBottom: 10 }}>
          {state.error}
        </div>
      )}
      <button type="submit" className={className ?? "btn btn-gold"} disabled={pending}>
        {pending ? pendingLabel : label}
      </button>
    </form>
  );
}
