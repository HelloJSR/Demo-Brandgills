"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { loginAction, type ActionState } from "../actions";

export default function LoginPage() {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    loginAction,
    undefined,
  );
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="auth-wrap full-bleed">
      <div className="auth-split-card">
        <aside className="auth-brand-panel">
          <div className="auth-brand-visual" aria-hidden="true">
            <span className="orbit o1">
              <span className="node" />
            </span>
            <span className="orbit o2">
              <span className="node" />
            </span>
            <span className="orbit o3">
              <span className="node" />
            </span>
            <span className="core-glow" />
          </div>
          <div className="auth-brand-logo">
            <div className="mark">BG</div>
            <div className="name">
              BrandGills<span>.</span>
            </div>
          </div>
          <h1 className="auth-brand-headline">
            AI-Powered
            <br />
            Influencer
            <br />
            <em>Marketing Platform</em>
          </h1>
          <div className="auth-feature-list">
            <div className="auth-feature">
              <div className="auth-feature-icon">
                <Icon name="discovery" size={18} />
              </div>
              <div>
                <b>Verified Creator Network</b>
                <span>10,000+ verified creators across every niche</span>
              </div>
            </div>
            <div className="auth-feature">
              <div className="auth-feature-icon">
                <Icon name="ai" size={18} />
              </div>
              <div>
                <b>AI Content Studio</b>
                <span>Generate captions, ads and creative in seconds</span>
              </div>
            </div>
            <div className="auth-feature">
              <div className="auth-feature-icon">
                <Icon name="shield" size={18} />
              </div>
              <div>
                <b>Secure Payments &amp; Agreements</b>
                <span>Escrow-backed payouts and e-signed contracts</span>
              </div>
            </div>
            <div className="auth-feature">
              <div className="auth-feature-icon">
                <Icon name="collab" size={18} />
              </div>
              <div>
                <b>End-to-End Collaboration</b>
                <span>From discovery to deliverables, all in one workspace</span>
              </div>
            </div>
          </div>
          <div className="auth-brand-footer">
            © 2026 BrandGills Ventures FZE. All rights reserved.
            <br />
            Secure Infrastructure V4.2
          </div>
        </aside>

        <div className="auth-form-panel">
          <div className="auth-form-card">
            <div className="auth-form-avatar">
              <Icon name="creators" size={24} />
            </div>
            <div className="auth-form-title center">Welcome Back</div>
            <div className="auth-form-sub center">
              Sign in to your account to continue managing campaigns and creators.
            </div>

            {state?.error && <div className="auth-error">{state.error}</div>}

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
                  style={{ color: "var(--color-gold)", fontWeight: 600 }}
                >
                  Forgot Password?
                </Link>
              </div>
              <button
                className="btn btn-primary btn-block btn-lg"
                type="submit"
                disabled={pending}
                style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
              >
                {pending ? <span className="spinner" /> : null}
                {pending ? "Signing in…" : "Sign In"}
                {!pending && <Icon name="arrowRight" size={16} />}
              </button>
            </form>

            <div className="auth-divider">OR</div>

            <div className="auth-footer">
              Don&apos;t have an account?{" "}
              <Link href="/register" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                Request an Account
                <Icon name="arrowRight" size={12} />
              </Link>
            </div>

            <div className="auth-trust-line">
              <Icon name="lock" size={11} />
              Secure login&nbsp;&nbsp;·&nbsp;&nbsp;Encrypted connection
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
