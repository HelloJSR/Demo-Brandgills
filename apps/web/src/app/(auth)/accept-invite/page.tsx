"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { createClient } from "@/lib/supabase/client";
import { PasswordInput } from "@/components/ui/PasswordInput";

type Phase = "checking" | "ready" | "invalid" | "done";

// Landing page for invites sent from the Admin Portal (e.g. Sales Team
// members). Supabase can deliver the invite session in three shapes
// depending on the project's auth settings / e-mail template — tokens in the
// URL hash, a PKCE ?code, or a ?token_hash — so all three are handled, then
// the member chooses their own password.
export default function AcceptInvitePage() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("checking");
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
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
      } else if (query.get("code")) {
        const { error: e } = await supabase.auth.exchangeCodeForSession(query.get("code")!);
        ok = !e;
      } else if (query.get("token_hash")) {
        const { error: e } = await supabase.auth.verifyOtp({ token_hash: query.get("token_hash")!, type: "invite" });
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
    const { error: updateError } = await createClient().auth.updateUser({ password });
    setPending(false);
    if (updateError) return setError(updateError.message);

    setPhase("done");
    // "/" routes every signed-in account to its own dashboard.
    setTimeout(() => router.replace("/"), 1200);
  }

  return (
    <AuthShell>
      <div className="auth-title">Welcome to BrandGills</div>
      <div className="auth-sub">Set a password to activate your account.</div>

      {phase === "checking" && <div className="text-sm text-muted">Checking your invite…</div>}

      {phase === "invalid" && (
        <div className="auth-error">
          This invite link is invalid or has expired. Ask your BrandGills administrator to send a new invite.
        </div>
      )}

      {phase === "done" && (
        <div className="badge badge-success" style={{ display: "flex" }}>
          Password set — taking you to your dashboard…
        </div>
      )}

      {phase === "ready" && (
        <form onSubmit={handleSubmit}>
          {error && <div className="auth-error">{error}</div>}
          <div className="field">
            <label htmlFor="password">New Password</label>
            <PasswordInput id="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <div className="hint">Use at least 8 characters.</div>
          </div>
          <div className="field">
            <label htmlFor="confirm">Confirm Password</label>
            <PasswordInput id="confirm" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </div>
          <button className="btn btn-gold btn-block" type="submit" disabled={pending}>
            {pending ? "Saving…" : "Set password & continue"}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
