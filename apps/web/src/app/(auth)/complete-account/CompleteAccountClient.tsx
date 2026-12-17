"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { CountrySelect } from "@/components/ui/CountrySelect";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { SIGNUP_OPTIONS, SIGNUP_OPTION_META, type SignupOption } from "@brandgills/shared";
import { DIAL_CODES } from "@/lib/currency";
import { limitMobile, mobilePlaceholder } from "@/lib/phone";
import { readReferralCookie } from "@/lib/referral-cookie";
import { CreatorCategorySelect, IndustrySelect, ReferralField, Req, UsernameField } from "../register/RegisterClient";
import { cancelGoogleSignupAction, completeGoogleSignupAction, type CompleteState } from "./actions";

const ROLE_ICONS: Record<SignupOption, IconName> = { creator: "creators", brand: "brands", agency: "building" };
const ROLE_SHORT: Record<SignupOption, string> = { creator: "Creator", brand: "Brand", agency: "Agency" };
const BRANDS_MANAGED = ["1–4", "5–10", "11–25", "More than 25"];
const HEARD_FROM = ["Instagram", "YouTube", "Google search", "LinkedIn", "A friend or colleague", "BrandGills Consultant", "Event or workshop", "Other"];
const noSubscribe = () => () => {};

/** "+91 98765 43210" from the picked country and the number typed without its prefix. */
function withDial(country: string, local: string): string {
  const t = local.trim();
  return !t || t.startsWith("+") || !DIAL_CODES[country] ? t : `${DIAL_CODES[country]} ${t.replace(/^0+/, "")}`;
}

function Opt() {
  return <span className="ca-opt">(optional)</span>;
}

type Props = { email: string; name: string; picture: string | null; niches: string[] };

/** The form after "Continue with Google" for someone who has no BrandGills account yet. */
export function CompleteAccountClient({ email, name, picture, niches }: Props) {
  const savedReferral = useSyncExternalStore(noSubscribe, readReferralCookie, () => "");
  const [role, setRole] = useState<SignupOption>("creator");
  const [country, setCountry] = useState("");
  const [mobileLocal, setMobileLocal] = useState("");
  const [waSame, setWaSame] = useState(true);
  const [waLocal, setWaLocal] = useState("");
  const [setPassword, setSetPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [brandsManaged, setBrandsManaged] = useState("");
  const [heardFrom, setHeardFrom] = useState("");
  const [state, formAction, pending] = useActionState<CompleteState, FormData>(completeGoogleSignupAction, undefined);
  const isBusiness = role !== "creator";
  const first = (name || email).split(/[\s@]/)[0];

  return (
    <div className="auth-wrap full-bleed">
      <div className="auth-split-card">
        <aside className="auth-brand-panel">
          <div className="auth-brand-logo">
            <BrandLogo priority />
          </div>
          <h1 className="auth-brand-headline tight">
            Almost <em className="inline">there</em>
          </h1>
          <p className="auth-brand-sub">Your Google account is connected. Add a few details so brands and creators know who you are, then your BrandGills account is ready.</p>

          <div className="ca-gacct">
            {picture ? (
              // eslint-disable-next-line @next/next/no-img-element -- Google's photo URL, shown once
              <img className="ca-av" src={picture} alt="" referrerPolicy="no-referrer" />
            ) : (
              <span className="ca-av">{first.charAt(0).toUpperCase()}</span>
            )}
            <div className="ca-who">
              <b>{name || first}</b>
              <span>{email}</span>
            </div>
            <span className="ca-verified">
              <Icon name="check" size={12} /> Verified
            </span>
          </div>

          <ol className="ca-steps">
            <li className="done">
              <span className="ca-dot">
                <Icon name="check" size={13} />
              </span>
              <div>
                <b>Signed in with Google</b>
                <span>Name and email received from Google</span>
              </div>
            </li>
            <li className="now">
              <span className="ca-dot">2</span>
              <div>
                <b>Your details</b>
                <span>Account type, mobile, country and a few basics</span>
              </div>
            </li>
            <li>
              <span className="ca-dot">3</span>
              <div>
                <b>{isBusiness ? "Quick review by our team" : "Start using BrandGills"}</b>
                <span>{isBusiness ? "You'll get an email when your account is approved" : "Your dashboard opens right away"}</span>
              </div>
            </li>
          </ol>

          <div className="auth-brand-footer tight">© 2026 BrandGills Ventures FZE. All rights reserved.</div>
        </aside>

        <div className="auth-form-panel">
          <div className="auth-mobile-logo">
            <BrandLogo priority />
          </div>
          <div className="auth-form-card reg-card ca-card">
            <div className="auth-form-title">Finish your account</div>
            <div className="auth-form-sub">
              Fields marked <Req /> are needed. You can change most of these later in your profile.
            </div>

            <div className="reg-role-label">
              I&apos;m joining as <Req />
            </div>
            <div className="reg-role-seg" role="radiogroup" aria-label="Account type">
              {SIGNUP_OPTIONS.map((r) => (
                <button key={r} type="button" role="radio" aria-checked={role === r} className={`reg-role${role === r ? " active" : ""}`} onClick={() => setRole(r)}>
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

              <div className="ca-sec">
                <h3>{role === "creator" ? "About you" : role === "brand" ? "About your brand" : "About your agency"}</h3>
                <div className="reg-grid">
                  <div className="field">
                    <label htmlFor="full_name">
                      Full Name <Req />
                    </label>
                    <input id="full_name" name="full_name" type="text" defaultValue={name} placeholder="Ananya Sharma" autoComplete="name" required />
                    <div className="reg-ref-status">
                      <span className="hint">Filled in from Google. Change it if needed.</span>
                    </div>
                  </div>

                  {role === "creator" && (
                    <>
                      <UsernameField />
                      <div className="field span-2">
                        <label htmlFor="category">
                          Primary Category <Req />
                        </label>
                        <CreatorCategorySelect niches={niches} />
                      </div>
                    </>
                  )}

                  {isBusiness && (
                    <div className="field">
                      <label htmlFor="business_name">
                        {role === "agency" ? "Agency Name" : "Business Name"} <Req />
                      </label>
                      <input
                        id="business_name"
                        name="business_name"
                        type="text"
                        placeholder={role === "agency" ? "Orbit Media Collective" : "Luxeva Cosmetics"}
                        autoComplete="organization"
                        required
                      />
                    </div>
                  )}

                  {role === "brand" && (
                    <div className="field">
                      <label htmlFor="category">
                        Industry <Req />
                      </label>
                      <IndustrySelect required placeholder="Select an industry" />
                    </div>
                  )}

                  {role === "agency" && (
                    <div className="field">
                      <label htmlFor="category">
                        Brands Managed <Opt />
                      </label>
                      <SearchSelect
                        id="category"
                        name="category"
                        value={brandsManaged}
                        onChange={setBrandsManaged}
                        placeholder="Select"
                        searchPlaceholder="Search"
                        emptyText="Nothing found"
                        options={BRANDS_MANAGED.map((b) => ({ value: b, label: b }))}
                      />
                    </div>
                  )}

                  <div className="field span-2">
                    <label htmlFor="email">Email Address</label>
                    <div className="ca-locked">
                      <input id="email" type="email" value={email} readOnly tabIndex={-1} />
                      <span className="ca-locked-tag">Verified by Google</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="ca-sec">
                <h3>
                  Contact <span>Used for deal updates and account security</span>
                </h3>
                <div className="reg-grid">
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
                        setMobileLocal((m) => limitMobile(code, m));
                        setWaLocal((m) => limitMobile(code, m));
                      }}
                    />
                    <div className="reg-ref-status">
                      <span className="hint">Prices and payouts show in this country&apos;s currency.</span>
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="mobile">
                      Mobile Number <Req />
                    </label>
                    <div className="reg-phone">
                      <span className="reg-dial">{DIAL_CODES[country] ?? "+"}</span>
                      <input
                        id="mobile"
                        type="tel"
                        inputMode="numeric"
                        placeholder={mobilePlaceholder(country)}
                        autoComplete="tel-national"
                        value={mobileLocal}
                        onChange={(e) => setMobileLocal(limitMobile(country, e.target.value))}
                        required
                      />
                    </div>
                    <input type="hidden" name="mobile" value={withDial(country, mobileLocal)} />
                  </div>

                  <div className="field span-2">
                    <label className="checkbox-row ca-check">
                      <input type="checkbox" name="whatsapp_same" checked={waSame} onChange={(e) => setWaSame(e.target.checked)} /> WhatsApp on the same number
                    </label>
                    {!waSame && (
                      <div className="ca-reveal">
                        <label htmlFor="whatsapp_local">
                          WhatsApp Number <Opt />
                        </label>
                        <div className="reg-phone">
                          <span className="reg-dial">{DIAL_CODES[country] ?? "+"}</span>
                          <input
                            id="whatsapp_local"
                            type="tel"
                            inputMode="numeric"
                            placeholder={mobilePlaceholder(country)}
                            value={waLocal}
                            onChange={(e) => setWaLocal(limitMobile(country, e.target.value))}
                          />
                        </div>
                        <input type="hidden" name="whatsapp" value={withDial(country, waLocal)} />
                      </div>
                    )}
                  </div>

                  <div className="field">
                    <label htmlFor="city">
                      City <Opt />
                    </label>
                    <input id="city" name="city" type="text" placeholder="Jaipur" autoComplete="address-level2" maxLength={80} />
                  </div>
                  <div className="field">
                    <label htmlFor="state">
                      State / Region <Opt />
                    </label>
                    <input id="state" name="state" type="text" placeholder="Rajasthan" autoComplete="address-level1" maxLength={80} />
                  </div>
                </div>
              </div>

              {isBusiness && (
                <div className="ca-sec">
                  <h3>
                    Business details <span>Optional — helps creators trust your brand</span>
                  </h3>
                  <div className="reg-grid">
                    <div className={`field${country === "IN" ? "" : " span-2"}`}>
                      <label htmlFor="website">
                        Website or Instagram <Opt />
                      </label>
                      <input id="website" name="website" type="text" placeholder="luxeva.com or @luxeva" autoComplete="url" maxLength={200} />
                    </div>
                    {country === "IN" && (
                      <div className="field">
                        <label htmlFor="gst">
                          GST Number <Opt />
                        </label>
                        <input id="gst" name="gst" type="text" placeholder="08ABCDE1234F1Z5" maxLength={15} autoComplete="off" spellCheck={false} style={{ textTransform: "uppercase" }} />
                        <div className="reg-ref-status">
                          <span className="hint">Printed on your invoices.</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="ca-sec">
                <h3>A little more</h3>
                <div className="reg-grid">
                  <div className="field span-2">
                    <label htmlFor="heard_from">
                      How did you hear about BrandGills? <Opt />
                    </label>
                    <SearchSelect
                      id="heard_from"
                      name="heard_from"
                      value={heardFrom}
                      onChange={setHeardFrom}
                      placeholder="Select one"
                      searchPlaceholder="Search"
                      emptyText="Nothing found — pick Other"
                      options={HEARD_FROM.map((h) => ({ value: h, label: h }))}
                    />
                  </div>
                </div>

                <ReferralField key={savedReferral} initial={savedReferral} country={country} />

                <label className="checkbox-row ca-check">
                  <input type="checkbox" name="set_password" checked={setPassword} onChange={(e) => setSetPassword(e.target.checked)} />
                  <span>
                    <b>Also set a password</b> — lets you sign in with your email and password too, not only with Google.
                  </span>
                </label>
                {setPassword && (
                  <div className="field ca-reveal">
                    <label htmlFor="password">
                      Password <Req />
                    </label>
                    <div className="input-icon-wrap has-right">
                      <span className="ii">
                        <Icon name="lock" size={15} />
                      </span>
                      <input id="password" name="password" type={showPassword ? "text" : "password"} placeholder="At least 8 characters" autoComplete="new-password" minLength={8} required />
                      <button type="button" className="ii-right" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "Hide password" : "Show password"}>
                        <Icon name={showPassword ? "eyeOff" : "eye"} size={15} />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="ca-terms">
                <label className="checkbox-row ca-check">
                  <input type="checkbox" name="terms" required />
                  <span>
                    I agree to the BrandGills{" "}
                    <a href="/terms" target="_blank" rel="noopener">
                      Terms of Service
                    </a>{" "}
                    and{" "}
                    <a href="/privacy" target="_blank" rel="noopener">
                      Privacy Policy
                    </a>
                    . <Req />
                  </span>
                </label>
              </div>

              {isBusiness && <p className="ca-note">Brand and agency accounts go live after a quick review by the BrandGills team. You&apos;ll get an email as soon as yours is approved.</p>}

              <button className="btn btn-gold btn-block btn-lg" type="submit" disabled={pending} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                {pending ? <span className="spinner" /> : null}
                {pending ? "Creating account…" : "Create my account"}
                {!pending && <Icon name="arrowRight" size={16} />}
              </button>
            </form>

            <form action={cancelGoogleSignupAction} className="ca-below">
              <span>
                Not you?{" "}
                <button type="submit" name="switch" value="1">
                  Use a different Google account
                </button>
              </span>
              <button type="submit" name="switch" value="0">
                Cancel
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
