"use client";

import { startTransition, useActionState, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { passwordChecks } from "@/lib/first-login";
import { logoutAction } from "../actions";
import { setFirstPassword, type FirstLoginState } from "./actions";

export function FirstLoginForm({ email, firstName }: { email: string; firstName: string }) {
  const [state, action, pending] = useActionState<FirstLoginState, FormData>(setFirstPassword, undefined);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const checks = passwordChecks(password);
  const rules = [...checks, { label: "Both passwords match", ok: confirm.length > 0 && confirm === password }];
  const score = checks.filter((c) => c.ok).length + (password.length >= 12 ? 1 : 0) + (/[^A-Za-z0-9]/.test(password) ? 1 : 0) + (password.length >= 16 ? 1 : 0);
  const strength = score >= 6 ? "Strong" : score >= 4 ? "Good" : score >= 2 ? "Weak" : "Too weak";
  const error = localError ?? state?.error ?? null;

  return (
    <>
      <div className="auth-title">Welcome, {firstName}</div>
      <div className="auth-sub">Set your own password to finish signing in.</div>

      <form
        onSubmit={(e) => {
          // Submitted by hand (not <form action>) so a server error keeps what was typed.
          e.preventDefault();
          if (!rules.every((r) => r.ok)) {
            setLocalError(confirm && confirm !== password ? "The two passwords don't match." : "Choose a password that meets every rule below.");
            return;
          }
          setLocalError(null);
          const fd = new FormData(e.currentTarget);
          startTransition(() => action(fd));
        }}
        style={{ display: "grid", gap: 14 }}
        noValidate
      >
        <div className="stx-fl-lock">
          <Icon name="lock" size={16} />
          <span>
            <b>Your one-time password has done its job</b>
            <small>Signed in as {email}. Choose a new password now — nothing else opens until you do.</small>
          </span>
        </div>

        {error && <div className="auth-error">{error}</div>}

        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="fl_pw">New password</label>
          <PasswordInput
            id="fl_pw"
            name="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setLocalError(null);
            }}
            required
          />
          <div className={`stx-meter s-${Math.min(score, 6)}`}>
            <i />
            <small>{password ? strength : "Strength"}</small>
          </div>
        </div>
        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="fl_pw2">Confirm new password</label>
          <PasswordInput
            id="fl_pw2"
            name="confirm"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => {
              setConfirm(e.target.value);
              setLocalError(null);
            }}
            required
          />
        </div>
        <ul className="stx-rules">
          {rules.map((r) => (
            <li key={r.label} className={r.ok ? "ok" : ""}>
              <Icon name={r.ok ? "check" : "close"} size={11} /> {r.label}
            </li>
          ))}
        </ul>
        <button className="btn btn-gold btn-block" type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save password & continue"}
        </button>
      </form>
      <form action={logoutAction} style={{ marginTop: 12, textAlign: "center" }}>
        <button type="submit" className="btn btn-ghost btn-sm">
          Not you? Sign out
        </button>
      </form>
    </>
  );
}
