"use client";

import { Suspense, useActionState, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { AuthFloaties } from "@/components/auth/AuthFloaties";
import { AuthStage } from "@/components/auth/AuthStage";
import { useSearchParams } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { checkReferralCode, checkUsernameAction, loadConsentDocs, registerAction, rememberReferralCode, type ActionState, type ReferralCheck } from "../actions";
import { readReferralCookie } from "@/lib/referral-cookie";
import { ConsentModal } from "@/components/auth/ConsentModal";
import type { LegalDoc, LegalKey } from "@/lib/legal-docs";
import type { UsernameCheck } from "@/lib/username";
import { USERNAME_MAX, USERNAME_MIN, cleanUsername } from "@/lib/username-rules";
import { SIGNUP_OPTIONS, SIGNUP_OPTION_META, type SignupOption } from "@brandgills/shared";
import { DIAL_CODES } from "@/lib/currency";
import { limitMobile, mobilePlaceholder } from "@/lib/phone";
import { CountrySelect } from "@/components/ui/CountrySelect";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { BrandLogo } from "@/components/brand/BrandLogo";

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

// Referral code from a BrandGills Business Consultant: filled in from a /register?ref=CODE
// link, or typed by hand. Checked live; the signup links the account to the
// agent, and their first paid membership gets the referral discount.
export function ReferralField({ initial, country }: { initial: string; country: string }) {
  const [open, setOpen] = useState(!!initial);
  const [code, setCode] = useState(cleanCode(initial));
  const [check, setCheck] = useState<{ code: string; result: ReferralCheck } | null>(null);

  // A code from a link (?ref=) is remembered on this device for the days the admin set.
  useEffect(() => {
    if (initial) rememberReferralCode(initial).catch(() => {});
  }, [initial]);

  useEffect(() => {
    if (code.length < 4) return;
    let live = true;
    const t = setTimeout(async () => {
      const result = await checkReferralCode(code, country || null).catch((): ReferralCheck => ({ ok: false, error: "Couldn't check the code right now." }));
      if (live) setCheck({ code, result });
    }, 450);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [code, country]);

  if (!open) {
    return (
      <button type="button" className="reg-ref-toggle" onClick={() => setOpen(true)}>
        <Icon name="users" size={14} /> Joining through a BrandGills Consultant? <b>Add referral code</b>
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
          <span className="hint">From the BrandGills Consultant who invited you. Leave it empty if you don&apos;t have one.</span>
        ) : code.length < 4 ? (
          <span className="hint">Enter the full code.</span>
        ) : !result ? (
          <span className="hint">Checking…</span>
        ) : result.ok ? (
          <span className="reg-ref-ok">
            <Icon name="checkCircle" size={14} />
            <span>
              Referred by <b>{result.agent}</b>
              {result.discount ? (
                <>
                  {" "}
                  · <b>{result.discount} off</b> your first membership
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
export function UsernameField() {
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
          !stripped && <span className="hint">{USERNAME_MIN}–{USERNAME_MAX} letters or numbers. Nobody else can use it once it&apos;s yours.</span>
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

export function Req() {
  return <span className="req">*</span>;
}

export function IndustrySelect({ required, placeholder }: { required?: boolean; placeholder: string }) {
  const [value, setValue] = useState("");
  return (
    <SearchSelect
      id="category"
      name="category"
      value={value}
      onChange={setValue}
      required={required}
      placeholder={placeholder}
      searchPlaceholder="Search industry"
      emptyText="No industry found"
      options={BRAND_INDUSTRIES.map((c) => ({ value: c, label: c }))}
    />
  );
}

/** A creator's Primary Category: the niches the admin keeps (Admin → Niches), the same list
 *  the creator profile, campaigns and the Find Creators filter use. Searchable. */
export function CreatorCategorySelect({ niches }: { niches: string[] }) {
  const [value, setValue] = useState("");
  return (
    <SearchSelect
      id="category"
      name="category"
      value={value}
      onChange={setValue}
      required
      placeholder="Select a category"
      searchPlaceholder="Search category, e.g. Fashion"
      emptyText="No category found — pick Other"
      options={[...niches, "Other"].map((n) => ({ value: n, label: n }))}
    />
  );
}

// Brand and Agency both create a Brand Portal account — the choice is
// only a label (business_type). Sales Team accounts are created by an admin,
// so there's no public signup option for them.
const noSubscribe = () => () => {};

function RegisterForm({ niches }: { niches: string[] }) {
  const searchParams = useSearchParams();
  // A referral code remembered from an earlier link (cookie); the link's own ?ref= wins.
  const savedReferral = useSyncExternalStore(noSubscribe, readReferralCookie, () => "");
  const referralInitial = searchParams.get("ref") ?? savedReferral;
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
  // Consent step: "Create Account" first opens the Terms / Privacy popup; ticking
  // "I agree" there submits the form (and goes on to the e-mail code).
  const formRef = useRef<HTMLFormElement>(null);
  const [agreed, setAgreed] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [legalDocs, setLegalDocs] = useState<Partial<Record<LegalKey, LegalDoc | null>> | null>(null);
  useEffect(() => {
    // Loaded in the background so the popup opens with the text already there.
    loadConsentDocs()
      .then(setLegalDocs)
      .catch(() => setLegalDocs({}));
  }, []);
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    // The browser has already checked the required fields by now.
    if (agreed) return;
    e.preventDefault();
    setConsentOpen(true);
  }
  function onAgree() {
    flushSync(() => {
      setAgreed(true);
      setConsentOpen(false);
    });
    formRef.current?.requestSubmit();
  }

  return (
    <div className="auth-wrap full-bleed">
      <AuthFloaties />
      <div className="auth-split-card">
        <aside className="auth-brand-panel">
          <div className="auth-brand-logo">
            <BrandLogo priority />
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
          {/* Phones: the brand panel is hidden, so the logo sits above the form. */}
          <div className="auth-mobile-logo">
            <BrandLogo priority />
          </div>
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

            <form ref={formRef} action={formAction} onSubmit={onSubmit}>
              {searchParams.get("by") && <input type="hidden" name="creator_ref" value={searchParams.get("by") ?? ""} />}
              {agreed && <input type="hidden" name="terms" value="on" />}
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
                      <CreatorCategorySelect niches={niches} />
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
                  <CountrySelect
                    id="country"
                    name="country"
                    required
                    value={country}
                    onChange={(code) => {
                      setCountry(code);
                      // A number typed for another country is cut to this country's length.
                      setMobileLocal((m) => limitMobile(code, m));
                    }}
                  />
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
                      inputMode="numeric"
                      placeholder={mobilePlaceholder(country)}
                      autoComplete="tel-national"
                      value={mobileLocal}
                      onChange={(e) => setMobileLocal(limitMobile(country, e.target.value))}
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

              <ReferralField key={referralInitial} initial={referralInitial} country={country} />

              <p className="reg-terms-note">
                By continuing you&apos;ll be asked to accept the <b>Terms of Service</b> and <b>Privacy Policy</b>.
              </p>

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

            <ConsentModal open={consentOpen} docs={legalDocs} onAgree={onAgree} onClose={() => setConsentOpen(false)} />

            <div className="auth-footer reg-footer">
              Already have an account? <Link href="/login">Log in</Link>
            </div>
            <div className="reg-join-sales">
              Want to work with us?{" "}
              <a href={`mailto:info@brandgills.ai?subject=${encodeURIComponent("I want to join the BrandGills sales team")}`}>Join our sales team</a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The sign-up page (page.tsx passes the admin's niche list). */
export function RegisterClient({ niches }: { niches: string[] }) {
  return (
    <Suspense fallback={null}>
      <RegisterForm niches={niches} />
    </Suspense>
  );
}
