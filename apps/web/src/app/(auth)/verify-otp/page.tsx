"use client";

import { Suspense, useActionState, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { verifyOtpAction, resendOtpAction, type ActionState } from "../actions";

function VerifyOtpForm() {
  const searchParams = useSearchParams();
  const email = searchParams.get("email") ?? "";
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    verifyOtpAction,
    undefined,
  );
  const [resendState, resendAction, resendPending] = useActionState<ActionState, FormData>(
    resendOtpAction,
    undefined,
  );

  function handleDigitChange(index: number, value: string) {
    const clean = value.replace(/\D/g, "").slice(-1);
    const next = [...digits];
    next[index] = clean;
    setDigits(next);
    if (clean && index < 5) {
      const el = document.getElementById(`otp-${index + 1}`);
      el?.focus();
    }
  }

  return (
    <AuthShell>
      <div className="auth-title">Verify your email</div>
      <div className="auth-sub">
        {email ? (
          <>
            We sent a 6-digit code to <strong>{email}</strong>. Enter it below to continue.
          </>
        ) : (
          "Enter the 6-digit code sent to your email to continue."
        )}
      </div>

      {state?.error && <div className="auth-error">{state.error}</div>}

      <form action={formAction}>
        <input type="hidden" name="email" value={email} />
        <input type="hidden" name="token" value={digits.join("")} />
        <div className="otp-inputs">
          {digits.map((d, i) => (
            <input
              key={i}
              id={`otp-${i}`}
              type="text"
              inputMode="numeric"
              maxLength={1}
              value={d}
              onChange={(e) => handleDigitChange(i, e.target.value)}
            />
          ))}
        </div>
        <button
          className="btn btn-primary btn-block btn-lg"
          type="submit"
          disabled={pending || digits.join("").length !== 6}
        >
          {pending ? "Verifying…" : "Verify & Continue"}
        </button>
      </form>

      <form action={resendAction} className="auth-footer">
        <input type="hidden" name="email" value={email} />
        Didn&apos;t get a code?{" "}
        <button
          type="submit"
          disabled={resendPending}
          style={{ background: "none", border: "none", padding: 0, font: "inherit" }}
        >
          <span style={{ color: "var(--color-black)", fontWeight: 600, borderBottom: "1px solid var(--color-gold)" }}>
            {resendPending ? "Sending…" : "Resend"}
          </span>
        </button>
        {resendState?.success && (
          <div className="hint mt-16">{resendState.success}</div>
        )}
        {resendState?.error && <div className="hint mt-16">{resendState.error}</div>}
      </form>
    </AuthShell>
  );
}

export default function VerifyOtpPage() {
  return (
    <Suspense fallback={null}>
      <VerifyOtpForm />
    </Suspense>
  );
}
