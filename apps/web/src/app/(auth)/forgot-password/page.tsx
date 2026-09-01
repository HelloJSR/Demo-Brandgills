"use client";

import { useActionState } from "react";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { forgotPasswordAction, type ActionState } from "../actions";

export default function ForgotPasswordPage() {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    forgotPasswordAction,
    undefined,
  );

  return (
    <AuthShell>
      <div className="auth-title">Forgot your password?</div>
      <div className="auth-sub">
        Enter the email linked to your account and we&apos;ll send a reset link.
      </div>

      {state?.error && <div className="auth-error">{state.error}</div>}
      {state?.success && (
        <div className="badge badge-success mb-16" style={{ display: "flex" }}>
          {state.success}
        </div>
      )}

      <form action={formAction}>
        <div className="field">
          <label htmlFor="email">Email Address</label>
          <input id="email" name="email" type="email" placeholder="you@company.com" required />
        </div>
        <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={pending}>
          {pending ? "Sending…" : "Send Reset Link"}
        </button>
      </form>

      <div className="auth-footer">
        <Link href="/login">&larr; Back to login</Link>
      </div>
    </AuthShell>
  );
}
