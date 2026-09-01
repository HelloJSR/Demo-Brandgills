"use client";

import { Suspense, useActionState, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { registerAction, type ActionState } from "../actions";
import {
  ACCOUNT_TYPE_META,
  REGISTRABLE_ACCOUNT_TYPES,
  type RegistrableAccountType,
} from "@brandgills/shared";

const CREATOR_CATEGORIES = ["Beauty", "Technology", "Food", "Fashion", "Fitness", "Gaming"];
const BRAND_INDUSTRIES = ["Beauty & Personal Care", "Apparel", "F&B", "Electronics", "FinTech"];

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
    <AuthShell wide>
      <div className="auth-title">Create your account</div>
      <div className="auth-sub">I&apos;m joining BrandGills as</div>

      <div className="role-select-grid">
        {REGISTRABLE_ACCOUNT_TYPES.map((r) => (
          <button
            key={r}
            type="button"
            className={`role-opt${role === r ? " active" : ""}`}
            onClick={() => setRole(r)}
          >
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
    </AuthShell>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={null}>
      <RegisterForm />
    </Suspense>
  );
}
