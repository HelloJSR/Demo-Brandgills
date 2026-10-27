"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { createClient } from "@/lib/supabase/client";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { finishPasswordReset } from "../first-login/actions";

type Phase = "checking" | "ready" | "invalid" | "done";

// Landing page of a password-reset e-mail. The link carries the reset
// session in one of three shapes (our own e-mail: ?token_hash; Supabase's
// e-mail: tokens in the URL hash, or a PKCE ?code), so all three are
// handled before the person chooses a new password.
export default function ResetPasswordPage() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function establishSession() {
      const supabase = createClient();
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const query = new URLSearchParams(window.location.search);
      let ok = false;
      if (hash.get("access_token") && hash.get("refresh_token")) {
        const { error: e } = await supabase.auth.setSession({ access_token: hash.get("access_token")!, refresh_token: hash.get("refresh_token")! });
        ok = !e;
      } else if (query.get("token_hash")) {
        const { error: e } = await supabase.auth.verifyOtp({ token_hash: query.get("token_hash")!, type: "recovery" });
        ok = !e;
      } else if (query.get("code")) {
        const { error: e } = await supabase.auth.exchangeCodeForSession(query.get("code")!);
        ok = !e;
      } else {
        const { data } = await supabase.auth.getSession();
        ok = !!data.session;
      }
      // Don't leave the one-time tokens sitting in the address bar.
      window.history.replaceState(null, "", window.location.pathname);
      if (!cancelled) setPhase(ok ? "ready" : "invalid");
    }
    void establishSession();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError("Use at least 8 characters.");
    if (password !== confirm) return setError("Passwords do not match.");

    setPending(true);
    const supabase = createClient();
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setPending(false);
      const same = updateError.code === "same_password" || /different from the old password/i.test(updateError.message);
      return setError(same ? "Choose a password different from your old one." : updateError.message);
    }
    await finishPasswordReset();
    await supabase.auth.signOut();
    setPending(false);
    setPhase("done");
    setTimeout(() => router.push("/login"), 1500);
  }

  return (
    <AuthShell>
      <div className="auth-title">Reset your password</div>
      <div className="auth-sub">Choose a new password for your BrandGills account.</div>

      {phase === "checking" && <div className="text-sm text-muted">Checking your reset link…</div>}
      {phase === "invalid" && (
        <>
          <div className="auth-error">This reset link is invalid or has expired. Links work once and only for a short time.</div>
          <Link href="/forgot-password" className="btn btn-gold btn-block btn-lg">
            Send me a new link
          </Link>
        </>
      )}
      {phase === "done" && (
        <div className="badge badge-success" style={{ display: "flex" }}>
          Password updated. Redirecting to sign in…
        </div>
      )}
      {phase === "ready" && (
        <>
          {error && <div className="auth-error">{error}</div>}
          <form onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="password">New Password</label>
              <PasswordInput id="password" placeholder="Enter new password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="confirm">Confirm New Password</label>
              <PasswordInput id="confirm" placeholder="Re-enter new password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
              <div className="hint">Use at least 8 characters with a number and a symbol.</div>
            </div>
            <button className="btn btn-gold btn-block btn-lg" type="submit" disabled={pending}>
              {pending ? "Updating…" : "Reset Password"}
            </button>
          </form>
        </>
      )}
    </AuthShell>
  );
}
