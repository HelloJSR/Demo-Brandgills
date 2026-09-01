"use client";

import { Suspense, useActionState, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { registerAction, type ActionState } from "../actions";
import {
  ACCOUNT_TYPE_META,
  REGISTRABLE_ACCOUNT_TYPES,
  type RegistrableAccountType,
} from "@brandgills/shared";

const CREATOR_CATEGORIES = ["Beauty", "Technology", "Food", "Fashion", "Fitness", "Gaming"];
const BRAND_INDUSTRIES = ["Beauty & Personal Care", "Apparel", "F&B", "Electronics", "FinTech"];

const ROLE_ICONS: Record<RegistrableAccountType, IconName> = {
  creator: "creators",
  brand: "brands",
  agency: "building",
  sales: "users",
};

function isRegistrableAccountType(value: string | null): value is RegistrableAccountType {
  return (REGISTRABLE_ACCOUNT_TYPES as readonly string[]).includes(value ?? "");
}

function RegisterForm() {
  const searchParams = useSearchParams();
  const roleParam = searchParams.get("role");
  const [role, setRole] = useState<RegistrableAccountType>(
    isRegistrableAccountType(roleParam) ? roleParam : "creator",
  );
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    registerAction,
    undefined,
  );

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
          <div className="auth-tagline">AI Powered Marketing Platform</div>
          <h1 className="auth-brand-headline tight">
            Create your
            <br />
            <em>account</em>
          </h1>
          <p className="auth-brand-sub">
            Join thousands of creators, brands and agencies growing together with AI.
          </p>
          <div className="auth-feature-list">
            {REGISTRABLE_ACCOUNT_TYPES.map((r) => (
              <div className="auth-feature" key={r}>
                <div className="auth-feature-icon">
                  <Icon name={ROLE_ICONS[r]} size={18} />
                </div>
                <div>
                  <b>{ACCOUNT_TYPE_META[r].label}</b>
                  <span>{ACCOUNT_TYPE_META[r].description}</span>
                </div>
              </div>
            ))}
          </div>
          <div className="auth-trust-row">
            <div className="auth-trust-item">
              <span className="auth-trust-icon">
                <Icon name="shield" size={16} />
              </span>
              <div>
                <b>Secure &amp; Trusted</b>
                <span>Your data is protected</span>
              </div>
            </div>
            <div className="auth-trust-item">
              <span className="auth-trust-icon">
                <Icon name="lock" size={16} />
              </span>
              <div>
                <b>Escrow Protected</b>
                <span>Safe payments &amp; agreements</span>
              </div>
            </div>
            <div className="auth-trust-item">
              <span className="auth-trust-icon">
                <Icon name="ai" size={16} />
              </span>
              <div>
                <b>AI Powered</b>
                <span>Work smarter, grow faster</span>
              </div>
            </div>
          </div>
          <div className="auth-brand-footer tight">© 2026 BrandGills Ventures FZE. All rights reserved.</div>
        </aside>

        <div className="auth-form-panel">
          <div className="auth-form-inner" style={{ maxWidth: 440 }}>
            <div className="auth-form-title">Create your account</div>
            <div className="auth-form-sub">I&apos;m joining BrandGills as</div>

            <div className="role-select-grid">
              {REGISTRABLE_ACCOUNT_TYPES.map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`role-opt${role === r ? " active" : ""}`}
                  onClick={() => setRole(r)}
                >
                  {role === r && (
                    <span className="role-check">
                      <Icon name="check" size={11} />
                    </span>
                  )}
                  <div className="role-icon">
                    <Icon name={ROLE_ICONS[r]} size={16} />
                  </div>
                  <div className="role-name">{ACCOUNT_TYPE_META[r].label}</div>
                  <div className="role-desc">{ACCOUNT_TYPE_META[r].description}</div>
                </button>
              ))}
            </div>

            {state?.error && <div className="auth-error">{state.error}</div>}

      <form action={formAction}>
        <input type="hidden" name="account_type" value={role} />

        {role === "creator" && (
          <>
            <div className="input-row">
              <div className="field">
                <label htmlFor="full_name">
                  Full Name <span className="req">*</span>
                </label>
                <input id="full_name" name="full_name" type="text" placeholder="Ananya Sharma" required />
              </div>
              <div className="field">
                <label htmlFor="username">
                  Username <span className="req">*</span>
                </label>
                <input id="username" name="username" type="text" placeholder="@ananya.creates" required />
              </div>
            </div>
            <div className="field">
              <label htmlFor="category">
                Primary Category <span className="req">*</span>
              </label>
              <select id="category" name="category" required defaultValue="">
                <option value="" disabled>
                  Select a category
                </option>
                {CREATOR_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        {role === "brand" && (
          <>
            <div className="field">
              <label htmlFor="business_name">
                Business Name <span className="req">*</span>
              </label>
              <input
                id="business_name"
                name="business_name"
                type="text"
                placeholder="Luxeva Cosmetics"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="category">
                Industry <span className="req">*</span>
              </label>
              <select id="category" name="category" required defaultValue="">
                <option value="" disabled>
                  Select an industry
                </option>
                {BRAND_INDUSTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        {role === "agency" && (
          <>
            <div className="field">
              <label htmlFor="business_name">
                Agency Name <span className="req">*</span>
              </label>
              <input
                id="business_name"
                name="business_name"
                type="text"
                placeholder="Orbit Media Collective"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="category">Brands Managed (approx.)</label>
              <input id="category" name="category" type="text" placeholder="e.g. 5-10" />
            </div>
          </>
        )}

        {role === "sales" && (
          <div className="field">
            <label htmlFor="full_name">
              Full Name <span className="req">*</span>
            </label>
            <input id="full_name" name="full_name" type="text" placeholder="Full name" required />
          </div>
        )}

        <div className="input-row">
          <div className="field">
            <label htmlFor="email">
              Email Address <span className="req">*</span>
            </label>
            <input id="email" name="email" type="email" placeholder="you@email.com" required />
          </div>
          <div className="field">
            <label htmlFor="mobile">
              Mobile Number <span className="req">*</span>
            </label>
            <input id="mobile" name="mobile" type="tel" placeholder="+91 98765 43210" required />
          </div>
        </div>

        <div className="field">
          <label htmlFor="password">
            Password <span className="req">*</span>
          </label>
          <input id="password" name="password" type="password" placeholder="Create a password" required />
          <div className="hint">Use at least 8 characters.</div>
        </div>

        <label className="checkbox-row mb-16">
          <input type="checkbox" name="terms" required />I agree to the{" "}
          <span style={{ color: "var(--color-gold)", fontWeight: 600 }}>Terms of Service</span> and{" "}
          <span style={{ color: "var(--color-gold)", fontWeight: 600 }}>Privacy Policy</span>
        </label>

        <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={pending}>
          {pending ? <span className="spinner" /> : null}
          {pending ? "Creating account…" : "Create Account"}
        </button>
      </form>

            <div className="auth-footer">
              Already have an account? <Link href="/login">Log in</Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={null}>
      <RegisterForm />
    </Suspense>
  );
}
