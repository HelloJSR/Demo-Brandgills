"use client";

import { useActionState, useState, useSyncExternalStore, type ReactNode } from "react";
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
  return <span className="ca-opt">Optional</span>;
}

function Hint({ children }: { children: ReactNode }) {
  return (
    <div className="reg-ref-status">
      <span className="hint">{children}</span>
    </div>
  );
}

/** One numbered block of the form. */
function Box({ n, title, sub, children }: { n: number; title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="ca-box">
      <header className="ca-box-head">
        <span className="ca-num">{n}</span>
        <div>
          <h3>{title}</h3>
          {sub && <p>{sub}</p>}
        </div>
      </header>
      <div className="ca-box-body">{children}</div>
    </section>
  );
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
  let n = 0;

  return (
    <div className="ca-page">
      <aside className="ca-side">
        <div className="ca-side-logo">
          <BrandLogo tone="onDark" priority />
        </div>

        <div className="ca-side-intro">
          <span className="ca-kicker">Step 2 of 3</span>
          <h1>
            Almost <em>there</em>
          </h1>
          <p>Your Google account is connected. Add a few details so brands and creators know who you are, then your BrandGills account is ready.</p>
        </div>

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

        <div className="ca-side-foot">
          <div className="ca-trust">
            <span>
              <Icon name="shield" size={14} /> Secure &amp; trusted
            </span>
            <span>
              <Icon name="lock" size={14} /> Payment protected
            </span>
            <span>
              <Icon name="ai" size={14} /> AI powered
            </span>
          </div>
          <div className="ca-copy">© 2026 BrandGills Ventures FZE. All rights reserved.</div>
        </div>
      </aside>

      <main className="ca-main">
        <div className="ca-form-wrap">
          <div className="ca-mobile-logo">
            <BrandLogo priority />
          </div>
          <div className="ca-title">
            <h2>Finish your account</h2>
            <p>
              Fields marked <Req /> are needed. You can change most of these later in your profile.
            </p>
          </div>

          {state?.error && <div className="auth-error">{state.error}</div>}

          <form action={formAction} className="ca-form">
            <input type="hidden" name="account_type" value={isBusiness ? "brand" : "creator"} />
            <input type="hidden" name="business_type" value={isBusiness ? role : ""} />

            <div className="ca-cols">
              <div className="ca-col">
                <Box n={++n} title="I'm joining as" sub="Pick the one that fits you best">
                  <div className="ca-roles" role="radiogroup" aria-label="Account type">
                    {SIGNUP_OPTIONS.map((r) => (
                      <button key={r} type="button" role="radio" aria-checked={role === r} className={`ca-role${role === r ? " active" : ""}`} onClick={() => setRole(r)}>
                        <span className="ca-role-icon">
                          <Icon name={ROLE_ICONS[r]} size={18} />
                        </span>
                        <b>{ROLE_SHORT[r]}</b>
                        <span>{SIGNUP_OPTION_META[r].description}</span>
                        <span className="ca-role-tick" aria-hidden>
                          <Icon name="check" size={11} />
                        </span>
                      </button>
                    ))}
                  </div>
                </Box>

                <Box n={++n} title={role === "creator" ? "About you" : role === "brand" ? "About your brand" : "About your agency"} sub="How you'll appear on BrandGills">
                  <div className="ca-grid">
                    <div className="field">
                      <label htmlFor="full_name">
                        Full Name <Req />
                      </label>
                      <input id="full_name" name="full_name" type="text" defaultValue={name} placeholder="Ananya Sharma" autoComplete="name" required />
                      <Hint>Filled in from Google. Change it if needed.</Hint>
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
                      <div className="field span-2">
                        <label htmlFor="category">
                          Industry <Req />
                        </label>
                        <IndustrySelect required placeholder="Select an industry" />
                      </div>
                    )}

                    {role === "agency" && (
                      <div className="field span-2">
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
                        <Icon name="mail" size={15} />
                        <input id="email" type="email" value={email} readOnly tabIndex={-1} />
                        <span className="ca-locked-tag">
                          <Icon name="check" size={11} /> Verified by Google
                        </span>
                      </div>
                    </div>
                  </div>
                </Box>
              </div>
              <div className="ca-col">
                <Box n={++n} title="Contact" sub="Used for deal updates and account security">
                  <div className="ca-grid">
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
                      <Hint>Prices and payouts show in this country&apos;s currency.</Hint>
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
                      <label className="ca-switch">
                        <input type="checkbox" name="whatsapp_same" checked={waSame} onChange={(e) => setWaSame(e.target.checked)} />
                        <span>
                          <b>WhatsApp on the same number</b>
                          <small>Untick to add a different WhatsApp number</small>
                        </span>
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
                </Box>

                {isBusiness && (
                  <Box n={++n} title="Business details" sub="Optional — helps creators trust your brand">
                    <div className="ca-grid">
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
                          <Hint>Printed on your invoices.</Hint>
                        </div>
                      )}
                    </div>
                  </Box>
                )}

                <Box n={++n} title="A little more" sub="All optional">
                  <div className="ca-grid">
                    <div className="field span-2">
                      <label htmlFor="heard_from">How did you hear about BrandGills?</label>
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
                    <div className="span-2">
                      <ReferralField key={savedReferral} initial={savedReferral} country={country} />
                    </div>
                    <div className="field span-2">
                      <label className="ca-switch">
                        <input type="checkbox" name="set_password" checked={setPassword} onChange={(e) => setSetPassword(e.target.checked)} />
                        <span>
                          <b>Also set a password</b>
                          <small>Lets you sign in with your email and password too, not only with Google.</small>
                        </span>
                      </label>
                      {setPassword && (
                        <div className="ca-reveal">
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
                  </div>
                </Box>
              </div>
            </div>

            <div className="ca-finish">
              <label className="ca-switch">
                <input type="checkbox" name="terms" required />
                <span>
                  <b>
                    I agree to the BrandGills{" "}
                    <a href="/terms" target="_blank" rel="noopener">
                      Terms of Service
                    </a>{" "}
                    and{" "}
                    <a href="/privacy" target="_blank" rel="noopener">
                      Privacy Policy
                    </a>{" "}
                    <Req />
                  </b>
                </span>
              </label>

              {isBusiness && (
                <p className="ca-note">
                  <Icon name="clock" size={14} />
                  Brand and agency accounts go live after a quick review by the BrandGills team. You&apos;ll get an email as soon as yours is approved.
                </p>
              )}

              <button className="btn btn-gold btn-block btn-lg ca-submit" type="submit" disabled={pending}>
                {pending ? <span className="spinner" /> : null}
                {pending ? "Creating account…" : "Create my account"}
                {!pending && <Icon name="arrowRight" size={16} />}
              </button>
            </div>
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
      </main>
    </div>
  );
}
