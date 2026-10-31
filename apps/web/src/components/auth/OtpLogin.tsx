"use client";

import { useActionState, useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { Icon } from "@/components/icons/Icon";
import { sendLoginOtpAction, verifyLoginOtpAction, type ActionState, type LoginOtpState } from "@/app/(auth)/actions";

const RESEND_AFTER = 30;

/**
 * Login with OTP: the member types their e-mail, gets a 6-digit code there and
 * types it in to sign in — for when they don't remember the password.
 */
export function OtpLogin({ initialEmail, onBack }: { initialEmail: string; onBack: () => void }) {
  const [email, setEmail] = useState(initialEmail);
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [wait, setWait] = useState(0);
  const [sendState, sendAction, sending] = useActionState<LoginOtpState, FormData>(async (prev, fd) => {
    const res = await sendLoginOtpAction(prev, fd);
    // A fresh code: clear the boxes and start the resend timer.
    if (res?.sent && !res.error) {
      setDigits(Array(6).fill(""));
      setWait(RESEND_AFTER);
    }
    return res;
  }, undefined);
  const [verifyState, verifyAction, verifying] = useActionState<ActionState, FormData>(verifyLoginOtpAction, undefined);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const sentTo = sendState?.sent;

  useEffect(() => {
    if (sentTo) boxes.current[0]?.focus();
  }, [sentTo, sendState]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  function fill(start: number, value: string) {
    const clean = value.replace(/\D/g, "");
    const next = [...digits];
    if (!clean) {
      next[start] = "";
      setDigits(next);
      return;
    }
    clean
      .slice(0, 6 - start)
      .split("")
      .forEach((d, k) => (next[start + k] = d));
    setDigits(next);
    boxes.current[Math.min(5, start + clean.length)]?.focus();
  }

  function onKey(i: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[i] && i > 0) boxes.current[i - 1]?.focus();
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    fill(0, e.clipboardData.getData("text"));
  }

  const code = digits.join("");

  if (!sentTo) {
    return (
      <form action={sendAction}>
        {sendState?.error && <div className="auth-error">{sendState.error}</div>}
        <div className="field">
          <label htmlFor="otp_email">Email Address</label>
          <div className="input-icon-wrap">
            <span className="ii">
              <Icon name="mail" size={15} />
            </span>
            <input id="otp_email" name="email" type="email" placeholder="you@company.com" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </div>
        </div>
        <button className="btn btn-gold btn-block btn-lg" type="submit" disabled={sending} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
          {sending ? <span className="spinner" /> : null}
          {sending ? "Sending code…" : "Send OTP"}
          {!sending && <Icon name="arrowRight" size={16} />}
        </button>
        <div className="otp-login-links">
          <button type="button" onClick={onBack}>
            ← Sign in with password
          </button>
        </div>
      </form>
    );
  }

  return (
    <>
      <p className="otp-login-sent">
        If <strong>{sentTo}</strong> has a BrandGills account, a 6-digit code is on its way. Check your inbox (and spam).
      </p>
      {(verifyState?.error || sendState?.error) && <div className="auth-error">{verifyState?.error ?? sendState?.error}</div>}
      <form action={verifyAction}>
        <input type="hidden" name="email" value={sentTo} />
        <input type="hidden" name="token" value={code} />
        <div className="otp-inputs">
          {digits.map((d, i) => (
            <input
              key={i}
              ref={(el) => {
                boxes.current[i] = el;
              }}
              type="text"
              inputMode="numeric"
              autoComplete={i === 0 ? "one-time-code" : "off"}
              aria-label={`Digit ${i + 1}`}
              maxLength={6}
              value={d}
              // Typing over a filled box keeps only the new digit; a pasted / autofilled code fills the rest.
              onChange={(e) => fill(i, d && e.target.value.length > 1 ? e.target.value.replace(d, "") : e.target.value)}
              onKeyDown={(e) => onKey(i, e)}
              onPaste={onPaste}
            />
          ))}
        </div>
        <button className="btn btn-gold btn-block btn-lg" type="submit" disabled={verifying || code.length !== 6} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
          {verifying ? <span className="spinner" /> : null}
          {verifying ? "Signing in…" : "Verify & Sign In"}
          {!verifying && <Icon name="arrowRight" size={16} />}
        </button>
      </form>
      <form action={sendAction} className="otp-login-links">
        <input type="hidden" name="email" value={sentTo} />
        <button type="button" onClick={onBack}>
          ← Sign in with password
        </button>
        <button type="submit" disabled={sending || wait > 0}>
          {sending ? "Sending…" : wait > 0 ? `Resend code in ${wait}s` : "Resend code"}
        </button>
      </form>
    </>
  );
}
