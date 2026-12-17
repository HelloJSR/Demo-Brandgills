"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { AuthFloaties } from "@/components/auth/AuthFloaties";
import { AuthStage } from "@/components/auth/AuthStage";
import { Icon } from "@/components/icons/Icon";
import { loginAction, type ActionState } from "@/app/(auth)/actions";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { OtpLogin } from "@/components/auth/OtpLogin";

const COPY = {
  public: {
    headline: "AI-Powered Influencer",
    em: "Marketing Platform",
    sub: "Discover creators, run campaigns, sign agreements and get paid securely — all in one place.",
    chips: [
      { icon: "discovery", text: "Verified creators" },
      { icon: "ai", text: "AI content studio" },
      { icon: "shield", text: "Secure payments" },
      { icon: "agreement", text: "E-signed agreements" },
    ],
    title: "Welcome Back",
    formSub: "Sign in to your account to continue managing campaigns and creators.",
  },
  sales: {
    headline: "BrandGills Sales Team",
    em: "Partner Portal",
    sub: "Your referral link, customers, Team Sales and commission payouts — all in one place.",
    chips: [
      { icon: "qr", text: "Referral link & QR" },
      { icon: "users", text: "My customers" },
      { icon: "sales", text: "Team Sales" },
      { icon: "wallet", text: "Commission payouts" },
    ],
    title: "Sales Team Login",
    formSub: "Sign in with the email and password BrandGills or your team leader sent you.",
  },
} as const;

/** The sign-in screen: the public one (creators, brands, agencies) or the Sales Team one at /sales-login. */

/** Google's four-colour "G", as Google asks sign-in buttons to show it. */
function GoogleMark() {
  return (
    <svg width="17" height="17" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export function LoginScreen({ variant = "public", notice, noticeOk }: { variant?: "public" | "sales"; notice?: string; noticeOk?: boolean }) {
  const copy = COPY[variant];
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    loginAction,
    undefined,
  );
  const [showPassword, setShowPassword] = useState(false);
  // "password" — the normal form; "otp" — Login with OTP (e-mail code instead of the password).
  const [mode, setMode] = useState<"password" | "otp">("password");
  const [email, setEmail] = useState("");

  return (
    <div className="auth-wrap full-bleed">
      <AuthFloaties />
      <div className="auth-split-card">
        <aside className="auth-brand-panel">
          <div className="auth-brand-logo">
            <BrandLogo priority />
          </div>
          <h1 className="auth-brand-headline tight">
            {copy.headline}
            <em>{copy.em}</em>
          </h1>
          <p className="auth-brand-sub">{copy.sub}</p>
          <AuthStage />
          <div className="auth-feature-chips">
            {copy.chips.map((c) => (
              <span key={c.text}>
                <Icon name={c.icon} size={13} /> {c.text}
              </span>
            ))}
          </div>
          <div className="auth-brand-footer">
            © 2026 BrandGills Ventures FZE. All rights reserved.
            <br />
            Secure Infrastructure V4.2
          </div>
        </aside>

        <div className="auth-form-panel">
          {/* Phones: the brand panel is hidden, so the logo sits above the form. */}
          <div className="auth-mobile-logo">
            <BrandLogo priority />
          </div>
          <div className="auth-form-card">
            <div className="auth-form-avatar">
              <Icon name={variant === "sales" ? "sales" : "creators"} size={24} />
            </div>
            <div className="auth-form-title center">{copy.title}</div>
            <div className="auth-form-sub center">{mode === "otp" ? "We'll e-mail you a 6-digit code — no password needed." : copy.formSub}</div>

            {mode === "otp" ? (
              <OtpLogin initialEmail={email} onBack={() => setMode("password")} />
            ) : (
              <>
            {state?.error ? <div className="auth-error">{state.error}</div> : notice ? <div className={noticeOk ? "auth-success" : "auth-error"}>{notice}</div> : null}

            <form action={formAction}>
              <div className="field">
                <label htmlFor="email">Email Address</label>
                <div className="input-icon-wrap">
                  <span className="ii">
                    <Icon name="mail" size={15} />
                  </span>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    placeholder="you@company.com"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="password">Password</label>
                <div className="input-icon-wrap has-right">
                  <span className="ii">
                    <Icon name="lock" size={15} />
                  </span>
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    className="ii-right"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    <Icon name={showPassword ? "eyeOff" : "eye"} size={15} />
                  </button>
                </div>
              </div>
              <div className="flex justify-between items-center mb-16">
                <label className="checkbox-row">
                  <input type="checkbox" name="remember" defaultChecked /> Remember me
                </label>
                <Link
                  href="/forgot-password"
                  className="text-sm"
                  style={{ color: "var(--gold-ink)", fontWeight: 600 }}
                >
                  Forgot Password?
                </Link>
              </div>
              <button
                className="btn btn-gold btn-block btn-lg"
                type="submit"
                disabled={pending}
                style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
              >
                {pending ? <span className="spinner" /> : null}
                {pending ? "Signing in…" : "Sign In"}
                {!pending && <Icon name="arrowRight" size={16} />}
              </button>
            </form>
            <button type="button" className="btn btn-secondary btn-block btn-lg otp-login-switch" onClick={() => setMode("otp")}>
              <Icon name="mail" size={16} />
              Login with OTP
            </button>
            {variant === "public" && (
              // A plain link: the browser leaves for Google's account picker and comes back signed in.
              <a href="/api/auth/google" className="btn btn-secondary btn-block btn-lg google-login-btn">
                <GoogleMark />
                Continue with Google
              </a>
            )}
              </>
            )}

            <div className="auth-divider">OR</div>

            {variant === "sales" ? (
              <div className="auth-footer">
                Not on the sales team yet? Ask your team leader or{" "}
                <Link href="/login" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  sign in as a creator or brand
                  <Icon name="arrowRight" size={12} />
                </Link>
              </div>
            ) : (
              <div className="auth-footer">
                Don&apos;t have an account?{" "}
                <Link href="/register" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  Request an Account
                  <Icon name="arrowRight" size={12} />
                </Link>
              </div>
            )}

            <div className="auth-trust-line">
              <Icon name="lock" size={11} />
              Secure login&nbsp;&nbsp;·&nbsp;&nbsp;Encrypted connection
            </div>
            <div className="auth-legal-links">
              <Link href="/terms">Terms of Service</Link>
              <span aria-hidden="true">·</span>
              <Link href="/privacy">Privacy Policy</Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
