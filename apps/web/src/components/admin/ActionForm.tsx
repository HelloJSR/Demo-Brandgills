"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import Link from "next/link";
import { useRouter } from "next/navigation";

export type AdminActionState = { error?: string; success?: string } | undefined;

// Client wrapper for admin server actions: shows the action's success/error
// message inline and disables the submit button while it runs. Fields are
// passed as children so the calling (server) page keeps full control of the
// form's markup.
export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel,
  submitClassName = "btn btn-gold btn-sm",
  confirmMessage,
  className,
  inline,
  redirectTo,
  cancelHref,
}: {
  action: (prev: AdminActionState, formData: FormData) => Promise<AdminActionState>;
  children?: ReactNode;
  submitLabel: string;
  pendingLabel?: string;
  submitClassName?: string;
  /** Browser confirm() before submitting — for destructive/irreversible actions. */
  confirmMessage?: string;
  className?: string;
  inline?: boolean;
  /** Form pages: go here once the action succeeds (usually the list page). */
  redirectTo?: string;
  /** Form pages: renders a Cancel link in the action bar. */
  cancelHref?: string;
}) {
  const [state, formAction, pending] = useActionState<AdminActionState, FormData>(action, undefined);
  const router = useRouter();
  const isPage = !!(redirectTo || cancelHref);
  const [confirm, dialog] = useConfirm();
  const confirmed = useRef(false);

  useEffect(() => {
    if (state?.success && redirectTo) router.push(redirectTo);
  }, [state, redirectTo, router]);

  return (
    <form
      action={formAction}
      className={`${inline ? "admin-inline-form" : ""} ${className ?? ""}`.trim() || undefined}
      onSubmit={(e) => {
        if (!confirmMessage) return;
        if (confirmed.current) {
          confirmed.current = false;
          return;
        }
        // In-app dialog instead of the browser confirm(); re-submits on "yes".
        e.preventDefault();
        const form = e.currentTarget;
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
        const danger = /reject|cancel|delete|remove|deactivat|suspend|revoke/i.test(`${confirmMessage} ${submitLabel}`);
        void confirm({ message: confirmMessage, confirmLabel: submitLabel, tone: danger ? "danger" : "default" }).then((ok) => {
          if (!ok) return;
          confirmed.current = true;
          form.requestSubmit(submitter ?? undefined);
        });
      }}
    >
      {children}
      {dialog}
      {isPage ? (
        <div className="adm-form-actions">
          <div className="adm-form-status">
            {state?.error && <span className="admin-form-msg error">{state.error}</span>}
            {state?.success && <span className="admin-form-msg success">{state.success}</span>}
          </div>
          {cancelHref && (
            <Link href={cancelHref} className="btn btn-secondary">
              Cancel
            </Link>
          )}
          <button type="submit" className="btn btn-gold" disabled={pending}>
            {pending ? pendingLabel ?? "Saving…" : submitLabel}
          </button>
        </div>
      ) : (
        <div className={inline ? "admin-inline-actions" : "admin-form-actions"}>
          <button type="submit" className={submitClassName} disabled={pending}>
            {pending ? pendingLabel ?? "Saving…" : submitLabel}
          </button>
          {state?.error && <span className="admin-form-msg error">{state.error}</span>}
          {state?.success && <span className="admin-form-msg success">{state.success}</span>}
        </div>
      )}
    </form>
  );
}
