"use client";

import { Suspense, useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { AuthFloaties } from "@/components/auth/AuthFloaties";
import { AuthStage } from "@/components/auth/AuthStage";
import { useSearchParams } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { checkReferralCode, checkUsernameAction, registerAction, type ActionState, type ReferralCheck } from "../actions";
import type { UsernameCheck } from "@/lib/username";
import { USERNAME_MAX, USERNAME_MIN, cleanUsername } from "@/lib/username-rules";
import { SIGNUP_OPTIONS, SIGNUP_OPTION_META, type SignupOption } from "@brandgills/shared";
import { DIAL_CODES } from "@/lib/currency";
import { CountrySelect } from "@/components/ui/CountrySelect";
import { BrandLogo } from "@/components/brand/BrandLogo";

const CREATOR_CATEGORIES = ["Beauty", "Technology", "Food", "Fashion", "Fitness", "Gaming"];
const BRAND_INDUSTRIES = ["Beauty & Personal Care", "Apparel", "F&B", "Electronics", "FinTech"];

const ROLE_ICONS: Record<SignupOption, IconName> = {
  creator: "creators",
  brand: "brands",
  agency: "building",
};

// Short labels for the segmented selector; the full label + description show
// in the hint line underneath.
const ROLE_SHORT: Record<SignupOption, string> = {
  creator: "Creator",
  brand: "Brand",
  agency: "Agency",
};

function isSignupOption(value: string | null): value is SignupOption {
  return (SIGNUP_OPTIONS as readonly string[]).includes(value ?? "");
}

const cleanCode = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);

// Referral code from a BrandGills sales agent: filled in from a /register?ref=CODE
// link, or typed by hand. Checked live; the signup links the account to the
// agent, and their first paid membership gets the referral discount.
function ReferralField({ initial }: { initial: string }) {
  const [open, setOpen] = useState(!!initial);
  const [code, setCode] = useState(cleanCode(initial));
  const [check, setCheck] = useState<{ code: string; result: ReferralCheck } | null>(null);

  useEffect(() => {
    if (code.length < 4) return;
    let live = true;
    const t = setTimeout(async () => {
      const result = await checkReferralCode(code).catch((): ReferralCheck => ({ ok: false, error: "Couldn't check the code right now." }));
      if (live) setCheck({ code, result });
    }, 450);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [code]);

  if (!open) {
    return (
      <button type="button" className="reg-ref-toggle" onClick={() => setOpen(true)}>
        <Icon name="users" size={14} /> Joining through a BrandGills agent? <b>Add referral code</b>
      </button>
    );
  }
  const result = check && check.code === code ? check.result : null;
  return (
    <div className="field reg-ref">
      <label htmlFor="referral_code">
        Referral code <span className="reg-ref-opt">Optional</span>
      </label>
      <div className="input-icon-wrap">
        <span className="ii">
          <Icon name="link" size={15} />
        </span>
        <input
          id="referral_code"
          name="referral_code"
          type="text"
          placeholder="e.g. RV7K2Q9P"
          autoComplete="off"
          spellCheck={false}
          value={code}
          onChange={(e) => setCode(cleanCode(e.target.value))}
          aria-describedby="referral_status"
          aria-invalid={result && !result.ok ? true : undefined}
        />
      </div>
      <div id="referral_status" className="reg-ref-status" aria-live="polite">
        {code.length === 0 ? (
          <span className="hint">From the agent who invited you. Leave it empty if you don&apos;t have one.</span>
        ) : code.length < 4 ? (
          <span className="hint">Enter the full code.</span>
        ) : !result ? (
          <span className="hint">Checking…</span>
        ) : result.ok ? (
          <span className="reg-ref-ok">
            <Icon name="checkCircle" size={14} />
            <span>
              Referred by <b>{result.agent}</b>
              {result.discountPct > 0 ? (
                <>
                  {" "}
                  · <b>{result.discountPct}% off</b> your first membership
                </>
              ) : null}
            </span>
          </span>
        ) : (
          <span className="reg-ref-err">{result.error}</span>
        )}
      </div>
    </div>
  );
}

// The creator's username: letters and numbers only, one per person. Checked live;
// when the name is taken the form offers free names close to it.
function UsernameField() {
  const [value, setValue] = useState("");
  const [stripped, setStripped] = useState(false);
  const [check, setCheck] = useState<{ name: string; result: UsernameCheck } | null>(null);

  useEffect(() => {
    if (value.length < USERNAME_MIN) return;
    let live = true;
    const t = setTimeout(async () => {
      const result = await checkUsernameAction(value).catch((): UsernameCheck => ({ ok: false, error: "Couldn't check the username right now.", suggestions: [] }));
      if (live) setCheck({ name: value, result });
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [value]);

  const result = check && check.name === value ? check.result : null;
  return (
    <div className="field">
      <label htmlFor="username">
        Username <Req />
      </label>
      <div className="input-icon-wrap">
        <span className="ii" aria-hidden>
          @
        </span>
        <input
          id="username"
          name="username"
          type="text"
          placeholder="ananyacreates"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={USERNAME_MAX}
          required
          value={value}
          onChange={(e) => {
            const typed = e.target.value.replace(/^@+/, "");
            const cleaned = cleanUsername(typed).slice(0, USERNAME_MAX);
            setStripped(cleaned !== typed.toLowerCase().slice(0, USERNAME_MAX));
            setValue(cleaned);
          }}
          aria-describedby="username_status"
          aria-invalid={result && !result.ok ? true : undefined}
        />
      </div>
      <div id="username_status" className="reg-ref-status" aria-live="polite">
        {stripped && <span className="reg-ref-err">Only letters and numbers are allowed: no spaces, dots or symbols.</span>}
        {value.length === 0 ? (
          !stripped && <span className="hint">{USERNAME_MIN}–{USERNAME_MAX} letters or numbers. Nobody else can use it once it's yours.</span>
        ) : value.length < USERNAME_MIN ? (
          <span className="hint">At least {USERNAME_MIN} letters or numbers.</span>
        ) : !result ? (
          <span className="hint">Checking…</span>
        ) : result.ok ? (
          <span className="reg-ref-ok">
            <Icon name="checkCircle" size={14} />
            <span>
              <b>@{result.username}</b> is available
            </span>
          </span>
        ) : (
          <>
            <span className="reg-ref-err">{result.error}</span>
            {result.suggestions.length > 0 && (
              <span className="reg-un-sugg">
                <span>You can use</span>
                {result.suggestions.map((s) => (
                  <button key={s} type="button" onClick={() => { setStripped(false); setValue(s); }}>
                    @{s}
                  </button>
                ))}
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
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

// Brand and Agency both create a Brand Portal account — the choice is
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
            <BrandLogo tone="onDark" priority />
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
                    <UsernameField />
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

              <ReferralField initial={searchParams.get("ref") ?? ""} />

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
