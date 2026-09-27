"use client";

import { useActionState, useRef, useEffect } from "react";
import { Icon } from "@/components/icons/Icon";
import { changePassword, type PasswordState } from "@/lib/actions/account";
import { PasswordInput } from "@/components/ui/PasswordInput";

export function ChangePasswordCard() {
  const [state, action, pending] = useActionState<PasswordState, FormData>(changePassword, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.success) formRef.current?.reset();
  }, [state]);

  return (
    <div className="card mt-16">
      <div className="card-header">
        <h3>
          <Icon name="lock" size={15} /> Password
        </h3>
      </div>
      <form action={action} ref={formRef}>
        {state?.error && <div className="auth-error mb-8">{state.error}</div>}
        {state?.success && <div className="dl-success">{state.success}</div>}
        <div className="field">
          <label htmlFor="current_password">Current password</label>
          <PasswordInput id="current_password" name="current_password" autoComplete="current-password" required />
        </div>
        <div className="input-row">
          <div className="field">
            <label htmlFor="new_password">New password</label>
            <PasswordInput id="new_password" name="new_password" autoComplete="new-password" minLength={8} required />
          </div>
          <div className="field">
            <label htmlFor="confirm_password">Confirm new password</label>
            <PasswordInput id="confirm_password" name="confirm_password" autoComplete="new-password" minLength={8} required />
          </div>
        </div>
        <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>
          {pending ? "Saving…" : "Change password"}
        </button>
      </form>
    </div>
  );
}
