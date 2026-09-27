"use client";

import { useActionState, useRef } from "react";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/icons/Icon";

type ActionState = { error?: string; success?: string } | undefined;

// One-click unlock for an Access Control lock point. Asks for confirmation
// when credits will be spent; the price shown is the admin-configured one
// passed down from the server (the server charges from settings, not this).
export function UnlockButton({
  action,
  credits,
  label = "Unlock",
  what,
  className = "btn btn-gold btn-sm",
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  credits: number;
  label?: string;
  /** Used in the confirmation prompt, e.g. "the brand name". */
  what?: string;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, undefined);
  const [confirm, dialog] = useConfirm();
  const confirmed = useRef(false);
  return (
    <form
      action={formAction}
      className="unlock-form"
      onSubmit={(e) => {
        if (credits <= 0) return;
        if (confirmed.current) {
          confirmed.current = false;
          return;
        }
        e.preventDefault();
        const form = e.currentTarget;
        void confirm({
          title: "Unlock with credits?",
          message: `Spend ${credits} credit${credits === 1 ? "" : "s"} to unlock ${what ?? "this"}?`,
          confirmLabel: `Unlock · ${credits} credit${credits === 1 ? "" : "s"}`,
          icon: "lock",
        }).then((ok) => {
          if (!ok) return;
          confirmed.current = true;
          form.requestSubmit();
        });
      }}
    >
      {dialog}
      <button type="submit" className={className} disabled={pending}>
        <Icon name="lock" size={12} /> {pending ? "Unlocking…" : `${label} · ${credits > 0 ? `${credits} credit${credits === 1 ? "" : "s"}` : "Free"}`}
      </button>
      {state?.error && <span className="unlock-error">{state.error}</span>}
    </form>
  );
}
