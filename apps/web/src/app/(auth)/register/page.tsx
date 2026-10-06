"use client";

import { Suspense, useActionState, useState } from "react";
import Link from "next/link";
import { AuthFloaties } from "@/components/auth/AuthFloaties";
import { AuthStage } from "@/components/auth/AuthStage";
import { useSearchParams } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { registerAction, type ActionState } from "../actions";
import { SIGNUP_OPTIONS, SIGNUP_OPTION_META, type SignupOption } from "@brandgills/shared";
import { DIAL_CODES } from "@/lib/currency";
import { CountrySelect } from "@/components/ui/CountrySelect";

const CREATOR_CATEGORIES = ["Beauty", "Technology", "Food", "Fashion", "Fitness", "Gaming"];
const BRAND_INDUSTRIES = ["Beauty & Personal Care", "Apparel", "F&B", "Electronics", "FinTech"];

const ROLE_ICONS: Record<SignupOption, IconName> = {
  creator: "creators",
  brand: "brands",
  agency: "building",
  agent: "users",
};

// Short labels for the segmented selector; the full label + description show
// in the hint line underneath.
const ROLE_SHORT: Record<SignupOption, string> = {
  creator: "Creator",
  brand: "Brand",
  agency: "Agency",
  agent: "Agent",
};

function isSignupOption(value: string | null): value is SignupOption {
  return (SIGNUP_OPTIONS as readonly string[]).includes(value ?? "");
}

function Req() {
  return <span className="req">*</span>;
}

function IndustrySelect({ required, placeholder }: { required?: boolean; placeholder: string }) {
  return (
    <select id="category" name="category" required={required} defaultValue="">
      <option value="" disabled={required}>
        {placeholder}
      </option>
      {BRAND_INDUSTRIES.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </select>
  );
}

// Brand, Agency and Agent all create a Brand Portal account — the choice is
// only a label (business_type). Sales Team accounts are created by an admin,
// so there's no public signup option for them.
function RegisterForm() {
  const searchParams = useSearchParams();
  const roleParam = searchParams.get("role");
  const [role, setRole] = useState<SignupOption>(isSignupOption(roleParam) ? roleParam : "creator");
  const [showPassword, setShowPassword] = useState(false);
  const [country, setCountry] = useState("");
  const [mobileLocal, setMobileLocal] = useState("");
  // Stored with the country's dialling prefix, e.g. "+971 50 123 4567".
  const trimmedMobile = mobileLocal.trim();
  const fullMobile =
    !trimmedMobile || trimmedMobile.startsWith("+") || !DIAL_CODES[country]
      ? trimmedMobile
      : `${DIAL_CODES[country]} ${trimmedMobile.replace(/^0+/, "")}`;
  const isBusiness = role !== "creator";
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    registerAction,
    undefined,
  );

  return (
    <div className="auth-wrap full-bleed">
      <AuthFloaties />
      <div className="auth-split-card">
        <aside className="auth-brand-panel">
          <div className="auth-brand-logo">
            <div className="mark">BG</div>
            <div className="name">
              BrandGills<span>.</span>
            </div>
          </div>
          <h1 className="auth-brand-headline tight">
            Create your <em className="inline">account</em>
          </h1>
          <p className="auth-brand-sub">
            Join thousands of creators, brands and agencies growing together with AI.
          </p>
          <AuthStage />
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
                <b>Payment Protected</b>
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
          <div className="auth-form-card reg-card">
            <div className="auth-form-title">Create your account</div>
            <div className="auth-form-sub">It takes less than a minute — no card required.</div>

            <div className="reg-role-label">I&apos;m joining as</div>
            <div className="reg-role-seg" role="radiogroup" aria-label="Account type">
              {SIGNUP_OPTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={role === r}
                  className={`reg-role${role === r ? " active" : ""}`}
                  onClick={() => setRole(r)}
                >
                  <Icon name={ROLE_ICONS[r]} size={15} />
                  <span>{ROLE_SHORT[r]}</span>
                </button>
              ))}
            </div>
            <div className="reg-role-hint">
              <Icon name="checkCircle" size={13} />
              <span>
                <b>{SIGNUP_OPTION_META[role].label}</b> — {SIGNUP_OPTION_META[role].description}
              </span>
            </div>

            {state?.error && <div className="auth-error">{state.error}</div>}

            <form action={formAction}>
              <input type="hidden" name="account_type" value={isBusiness ? "brand" : "creator"} />
              <input type="hidden" name="business_type" value={isBusiness ? role : ""} />
              {/* Sales-team referral link: /register?ref=CODE (resolved in the DB on signup). */}
              <input type="hidden" name="referral_code" value={searchParams.get("ref") ?? ""} />

              <div className="reg-grid">
                {role === "creator" && (
                  <>
                    <div className="field">
                      <label htmlFor="full_name">
                        Full Name <Req />
                      </label>
                      <input
                        id="full_name"
                        name="full_name"
                        type="text"
                        placeholder="Ananya Sharma"
                        autoComplete="name"
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="username">
                        Username <Req />
                      </label>
                      <input
                        id="username"
                        name="username"
                        type="text"
                        placeholder="@ananya.creates"
                        autoComplete="off"
                        required
                      />
                    </div>
                    <div className="field span-2">
                      <label htmlFor="category">
                        Primary Category <Req />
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
                        Business Name <Req />
                      </label>
                      <input
                        id="business_name"
                        name="business_name"
                        type="text"
                        placeholder="Luxeva Cosmetics"
                        autoComplete="organization"
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="category">
                        Industry <Req />
                      </label>
                      <IndustrySelect required placeholder="Select an industry" />
                    </div>
                  </>
                )}

                {role === "agency" && (
                  <>
                    <div className="field">
                      <label htmlFor="business_name">
                        Agency Name <Req />
                      </label>
                      <input
                        id="business_name"
                        name="business_name"
                        type="text"
                        placeholder="Orbit Media Collective"
                        autoComplete="organization"
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="category">Brands Managed</label>
                      <input id="category" name="category" type="text" placeholder="e.g. 5-10" autoComplete="off" />
                    </div>
                  </>
                )}

                {role === "agent" && (
                  <>
                    <div className="field">
                      <label htmlFor="business_name">
                        Your Name <Req />
                      </label>
                      <input
                        id="business_name"
                        name="business_name"
                        type="text"
                        placeholder="Rahul Mehta"
                        autoComplete="name"
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="category">Industry</label>
                      <IndustrySelect placeholder="Optional" />
                    </div>
                  </>
                )}

                <div className="field">
                  <label htmlFor="country">
                    Country <Req />
                  </label>
                  <CountrySelect id="country" name="country" required value={country} onChange={setCountry} />
                </div>
                <div className="field">
                  <label htmlFor="mobile">
                    Mobile Number <Req />
                  </label>
                  <div className="reg-phone">
                    <span className="reg-dial">{DIAL_CODES[country] ?? "+"}</span>
                    <input
                      id="mobile"
                      name="mobile_local"
                      type="tel"
                      placeholder="50 123 4567"
                      autoComplete="tel-national"
                      value={mobileLocal}
                      onChange={(e) => setMobileLocal(e.target.value)}
                      required
                    />
                  </div>
                  <input type="hidden" name="mobile" value={fullMobile} />
                </div>

                <div className="field">
                  <label htmlFor="email">
                    Email Address <Req />
                  </label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    placeholder="you@email.com"
                    autoComplete="email"
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="password">
                    Password <Req />
                  </label>
                  <div className="input-icon-wrap has-right">
                    <span className="ii">
                      <Icon name="lock" size={15} />
                    </span>
                    <input
                      id="password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      placeholder="At least 8 characters"
                      autoComplete="new-password"
                      minLength={8}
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
              </div>

              <label className="checkbox-row reg-terms">
                <input type="checkbox" name="terms" required />
                <span>
                  I agree to the <b>Terms of Service</b> and <b>Privacy Policy</b>
                </span>
              </label>

              <button
                className="btn btn-gold btn-block btn-lg"
                type="submit"
                disabled={pending}
                style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
              >
                {pending ? <span className="spinner" /> : null}
                {pending ? "Creating account…" : "Create Account"}
                {!pending && <Icon name="arrowRight" size={16} />}
              </button>
            </form>

            <div className="auth-footer reg-footer">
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
