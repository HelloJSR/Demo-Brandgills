"use client";

import { startTransition, useActionState, useEffect, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import { STATES_BY_COUNTRY, citiesOf, regionLabelOf } from "@/lib/geo-regions";
import { checkMobile, dialOf, limitMobile, mobilePlaceholder } from "@/lib/phone";
import { LanguageSelect } from "./LanguageSelect";
import { DatePicker } from "@/components/ui/DatePicker";
import { addTeamAgent, type AddAgentState, type AgentField } from "@/app/sales/team/actions";
import { initials } from "./team-types";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

// Sales → My Team → "Add sales agent": one full form (no steps) — personal,
// address, role and emergency details on the left; a live preview with the
// rates and what happens next on the right.

interface Draft {
  name: string;
  email: string;
  phone: string;
  dob: string;
  gender: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  country: string;
  postal: string;
  sponsorId: string;
  territory: string;
  joining: string;
  type: "full_time" | "part_time" | "freelance";
  languages: string[];
  experience: string;
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
  notes: string;
}

export interface SponsorOption {
  id: string;
  name: string;
  /** 0 = the viewer. */
  level: number;
}

const ENGAGEMENTS: { id: Draft["type"]; label: string }[] = [
  { id: "full_time", label: "Full-time" },
  { id: "part_time", label: "Part-time" },
  { id: "freelance", label: "Freelance" },
];
const REQUIRED: (keyof Draft)[] = ["name", "email", "phone", "line1", "city", "state", "country", "sponsorId", "joining", "type"];

/** Focus the first field with an error once it has rendered. */
function focusFirstInvalid() {
  setTimeout(() => document.querySelector<HTMLElement>(".agf input[aria-invalid='true'], .agf select[aria-invalid='true'], .agf textarea[aria-invalid='true']")?.focus(), 0);
}

function Section({ icon, title, sub, children }: { icon: IconName; title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="agf-sec">
      <header>
        <span className="agf-sec-ic">
          <Icon name={icon} size={15} />
        </span>
        <div>
          <h4>{title}</h4>
          {sub && <small>{sub}</small>}
        </div>
      </header>
      <div className="agf-sec-body">{children}</div>
    </section>
  );
}

export function AddAgentSheet({
  startSponsor,
  sponsors,
  viewerPct,
  standardPct,
  overridePcts,
  defaultCountry,
  onClose,
}: {
  startSponsor: string;
  sponsors: SponsorOption[];
  viewerPct: number;
  standardPct: number;
  overridePcts: number[];
  defaultCountry: string;
  onClose: () => void;
}) {
  const [round, setRound] = useState(0);
  return <AgentForm key={round} {...{ startSponsor, sponsors, viewerPct, standardPct, overridePcts, defaultCountry, onClose }} onAnother={() => setRound((r) => r + 1)} />;
}

function AgentForm({
  startSponsor,
  sponsors,
  viewerPct,
  standardPct,
  overridePcts,
  defaultCountry,
  onClose,
  onAnother,
}: {
  startSponsor: string;
  sponsors: SponsorOption[];
  viewerPct: number;
  standardPct: number;
  overridePcts: number[];
  defaultCountry: string;
  onClose: () => void;
  onAnother: () => void;
}) {
  const [state, formAction, pending] = useActionState<AddAgentState, FormData>(addTeamAgent, undefined);
  const today = new Date().toLocaleDateString("en-CA");
  const [d, setD] = useState<Draft>({
    name: "",
    email: "",
    phone: "",
    dob: "",
    gender: "",
    line1: "",
    line2: "",
    city: "",
    state: "",
    country: COUNTRY_OPTIONS.some((c) => c.code === defaultCountry) ? defaultCountry : "AE",
    postal: "",
    sponsorId: sponsors.some((s) => s.id === startSponsor) ? startSponsor : sponsors[0].id,
    territory: "",
    joining: today,
    type: "full_time",
    languages: ["English"],
    experience: "",
    emergencyName: "",
    emergencyRelation: "",
    emergencyPhone: "",
    notes: "",
  });
  const [errors, setErrors] = useState<Partial<Record<keyof Draft | "photo", string>>>({});
  const [otherCity, setOtherCity] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);

  // A server-side error lands on its field (set while rendering, when a new result arrives).
  const serverError = state && !state.ok ? state : null;
  const [seen, setSeen] = useState<AddAgentState>(undefined);
  if (state !== seen) {
    setSeen(state);
    if (serverError?.field) setErrors((e) => ({ ...e, [serverError.field as AgentField]: serverError.error }));
  }
  useEffect(() => {
    if (serverError?.field) focusFirstInvalid();
  }, [serverError]);

  // Escape closes the sheet (not while saving).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, pending]);

  const sponsor = sponsors.find((s) => s.id === d.sponsorId) ?? sponsors[0];
  const level = sponsor.level + 1;
  const filled = REQUIRED.filter((k) => String(d[k] ?? "").trim()).length;
  const pct = Math.round((filled / REQUIRED.length) * 100);
  const typeLabel = ENGAGEMENTS.find((t) => t.id === d.type)?.label ?? "";
  // State / emirate / province and city follow the country picked.
  const states = STATES_BY_COUNTRY[d.country] ?? [];
  const cities = d.state ? citiesOf(d.country, d.state) : [];
  const regionLabel = regionLabelOf(d.country);
  const dial = dialOf(d.country);
  const cityIsOther = cities.length > 0 && (otherCity || (d.city !== "" && !cities.includes(d.city)));
  const changeCountry = (code: string) => {
    const only = STATES_BY_COUNTRY[code]?.length === 1 ? STATES_BY_COUNTRY[code][0] : "";
    setD((x) => ({ ...x, country: code, state: only, city: "", phone: limitMobile(code, x.phone), emergencyPhone: limitMobile(code, x.emergencyPhone) }));
    setOtherCity(false);
    setErrors((e) => ({ ...e, country: undefined, state: undefined, city: undefined, phone: undefined, emergencyPhone: undefined }));
  };

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setD((x) => ({ ...x, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const input = (k: keyof Draft) => ({
    name: k,
    value: String(d[k] ?? ""),
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => set(k, e.target.value as never),
    "aria-invalid": errors[k] ? true : undefined,
    className: errors[k] ? "is-err" : undefined,
  });
  const err = (k: keyof Draft | "photo") => (errors[k] ? <div className="agf-err">{errors[k]}</div> : null);
  const pickPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    setErrors((x) => ({ ...x, photo: undefined }));
    setPhoto(null);
    setPhotoFile(null);
    if (!f) return;
    if (!f.type.startsWith("image/")) return setErrors((x) => ({ ...x, photo: "Choose an image file." }));
    if (f.size > 5 * 1024 * 1024) return setErrors((x) => ({ ...x, photo: "The photo must be under 5 MB." }));
    setPhotoFile(f);
    const r = new FileReader();
    r.onload = () => setPhoto(r.result as string);
    r.readAsDataURL(f);
  };

  // Submitted by hand (not <form action>) so a failed attempt keeps every field, the photo included.
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next: Partial<Record<keyof Draft | "photo", string>> = {};
    for (const k of REQUIRED) if (!String(d[k] ?? "").trim()) next[k] = "Required";
    if (d.email && !/^\S+@\S+\.\S+$/.test(d.email.trim())) next.email = "Enter a valid e-mail — the login details go here.";
    const mobile = d.phone ? checkMobile(d.country, d.phone) : null;
    if (mobile && !mobile.ok) next.phone = mobile.error;
    const emergency = d.emergencyPhone ? checkMobile(d.country, d.emergencyPhone) : null;
    if (emergency && !emergency.ok) next.emergencyPhone = emergency.error;
    if (d.joining && d.joining < today) next.joining = "The joining date can't be in the past.";
    if (errors.photo) next.photo = errors.photo;
    setErrors(next);
    if (Object.keys(next).length) return focusFirstInvalid();
    const fd = new FormData(e.currentTarget);
    fd.delete("photo");
    if (mobile?.ok) fd.set("phone", mobile.full);
    if (emergency?.ok) fd.set("emergencyPhone", emergency.full);
    if (photoFile) fd.set("photo", photoFile);
    startTransition(() => formAction(fd));
  };

  const done = state?.ok ? state : null;

  return (
    <div className="agf-wrap" role="dialog" aria-modal="true" aria-label="Add a sales agent">
      <div className="agf">
        <header className="agf-head">
          <div>
            <span className="agf-kicker">
              <Icon name="sales" size={12} /> Sales team
            </span>
            <h2>{done ? (done.emailed ? "Login details sent" : "Agent added") : "Add a sales agent"}</h2>
            <p>{done ? `${done.name} is in your team now.` : "Fill in their details once. They get a login e-mail with a one-time password and set their own password on first sign-in."}</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose} disabled={pending}>
            <Icon name="close" size={16} />
          </button>
        </header>

        {done ? (
          <div className="agf-sent">
            <AddedView result={done} onAnother={onAnother} onClose={onClose} />
          </div>
        ) : (
          <form className="agf-body" onSubmit={submit} noValidate>
            <input type="hidden" name="type" value={d.type} />
            {d.languages.map((l) => (
              <input key={l} type="hidden" name="languages" value={l} />
            ))}
            <div className="agf-main">
              {serverError && !serverError.field && (
                <div className="auth-error" role="alert">
                  {serverError.error}
                </div>
              )}
              <Section icon="creators" title="Personal details" sub="Who the agent is and how to reach them.">
                <div className="agf-person">
                  <label className="agf-photo" style={photo ? { backgroundImage: `url('${photo}')` } : undefined}>
                    {!photo && (d.name ? <b>{initials(d.name)}</b> : <Icon name="upload" size={18} />)}
                    <span>{photo ? "Change" : "Photo"}</span>
                    <input type="file" accept="image/*" className="visually-hidden" onChange={pickPhoto} aria-label="Agent photo" />
                  </label>
                  <div className="agf-grid">
                    <div className="field span-2">
                      <label htmlFor="agf_name">
                        Full name <span className="req">*</span>
                      </label>
                      <input id="agf_name" placeholder="Aditi Sharma" autoComplete="off" maxLength={120} {...input("name")} />
                      {err("name") ?? err("photo")}
                    </div>
                    <div className="field">
                      <label htmlFor="agf_email">
                        E-mail <span className="req">*</span>
                      </label>
                      <input id="agf_email" type="email" placeholder="aditi@email.com" autoComplete="off" maxLength={254} {...input("email")} />
                      {err("email") ?? <div className="hint">Login details are sent here.</div>}
                    </div>
                    <div className="field">
                      <label htmlFor="agf_phone">
                        Mobile <span className="req">*</span>
                      </label>
                      <div className="agf-phone">
                        <span className="agf-dial">{dial || "+"}</span>
                        <input
                          id="agf_phone"
                          type="tel"
                          inputMode="numeric"
                          placeholder={mobilePlaceholder(d.country)}
                          {...input("phone")}
                          onChange={(e) => set("phone", limitMobile(d.country, e.target.value))}
                        />
                      </div>
                      {err("phone")}
                    </div>
                    <div className="field">
                      <label htmlFor="agf_dob">Date of birth</label>
                      <DatePicker
                        id="agf_dob"
                        name="dob"
                        value={d.dob}
                        onChange={(v) => set("dob", v)}
                        max={today}
                        openToYear
                        placeholder="Select date of birth"
                        invalid={!!errors.dob}
                      />
                      {err("dob")}
                    </div>
                    <div className="field">
                      <label htmlFor="agf_gender">Gender</label>
                      <select id="agf_gender" {...input("gender")}>
                        <option value="">Prefer not to say</option>
                        <option>Female</option>
                        <option>Male</option>
                        <option>Other</option>
                      </select>
                    </div>
                  </div>
                </div>
              </Section>

              <Section icon="globe" title="Address" sub="Used for their agreement and payouts.">
                <div className="agf-grid">
                  <div className="field span-2">
                    <label htmlFor="agf_l1">
                      Address line 1 <span className="req">*</span>
                    </label>
                    <input id="agf_l1" placeholder="Flat / building, street" maxLength={160} {...input("line1")} />
                    {err("line1")}
                  </div>
                  <div className="field span-2">
                    <label htmlFor="agf_l2">Address line 2</label>
                    <input id="agf_l2" placeholder="Area, landmark (optional)" maxLength={160} {...input("line2")} />
                  </div>
                  <div className="field">
                    <label htmlFor="agf_country">
                      Country <span className="req">*</span>
                    </label>
                    <select id="agf_country" {...input("country")} onChange={(e) => changeCountry(e.target.value)}>
                      {COUNTRY_OPTIONS.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    {err("country")}
                  </div>
                  <div className="field">
                    <label htmlFor="agf_state">
                      {regionLabel} <span className="req">*</span>
                    </label>
                    {states.length > 0 ? (
                      <select
                        id="agf_state"
                        {...input("state")}
                        onChange={(e) => {
                          set("state", e.target.value);
                          set("city", "");
                          setOtherCity(false);
                        }}
                      >
                        <option value="">Select {regionLabel.toLowerCase()}</option>
                        {states.map((x) => (
                          <option key={x} value={x}>
                            {x}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input id="agf_state" placeholder={regionLabel} maxLength={80} {...input("state")} />
                    )}
                    {err("state")}
                  </div>
                  <div className="field">
                    <label htmlFor="agf_city">
                      City <span className="req">*</span>
                    </label>
                    {cities.length > 0 ? (
                      <>
                        <select
                          id="agf_city"
                          name={cityIsOther ? undefined : "city"}
                          value={cityIsOther ? "__other" : d.city}
                          aria-invalid={errors.city ? true : undefined}
                          className={errors.city ? "is-err" : undefined}
                          onChange={(e) => {
                            if (e.target.value === "__other") {
                              setOtherCity(true);
                              set("city", "");
                            } else {
                              setOtherCity(false);
                              set("city", e.target.value);
                            }
                          }}
                        >
                          <option value="">Select city</option>
                          {cities.map((x) => (
                            <option key={x} value={x}>
                              {x}
                            </option>
                          ))}
                          <option value="__other">Other city…</option>
                        </select>
                        {cityIsOther && <input className={errors.city ? "is-err" : undefined} style={{ marginTop: 8 }} name="city" placeholder="Type the city" maxLength={80} value={d.city} onChange={(e) => set("city", e.target.value)} />}
                      </>
                    ) : (
                      <input id="agf_city" placeholder={d.state || states.length === 0 ? "City" : "Select the " + regionLabel.toLowerCase() + " first"} maxLength={80} {...input("city")} />
                    )}
                    {err("city")}
                  </div>
                  <div className="field">
                    <label htmlFor="agf_postal">PO Box / Postal code</label>
                    <input id="agf_postal" placeholder="12345" maxLength={20} {...input("postal")} />
                  </div>
                </div>
              </Section>

              <Section icon="sales" title="Role in your team" sub="Where they sit and how they'll work.">
                <div className="agf-grid">
                  <div className="field span-2">
                    <label htmlFor="agf_sponsor">
                      Reports to <span className="req">*</span>
                    </label>
                    <select id="agf_sponsor" {...input("sponsorId")}>
                      {sponsors.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.level === 0 ? `${s.name} (you)` : s.name} — new agent will be L{s.level + 1}
                          {s.level < overridePcts.length ? ` · earns you ${overridePcts[s.level]}%` : ""}
                        </option>
                      ))}
                    </select>
                    {err("sponsorId")}
                  </div>
                  <div className="field">
                    <label htmlFor="agf_join">
                      Joining date <span className="req">*</span>
                    </label>
                    <DatePicker
                      id="agf_join"
                      name="joining"
                      value={d.joining}
                      onChange={(v) => set("joining", v)}
                      min={today}
                      placeholder="Select joining date"
                      invalid={!!errors.joining}
                    />
                    {err("joining")}
                  </div>
                  <div className="field">
                    <label id="agf_type_l">
                      Engagement <span className="req">*</span>
                    </label>
                    <div className="agf-seg" role="radiogroup" aria-labelledby="agf_type_l">
                      {ENGAGEMENTS.map((t) => (
                        <button type="button" key={t.id} role="radio" aria-checked={d.type === t.id} className={d.type === t.id ? "on" : ""} onClick={() => set("type", t.id)}>
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="agf_terr">Territory / area</label>
                    <input id="agf_terr" placeholder="e.g. Dubai Marina, JLT" maxLength={120} {...input("territory")} />
                  </div>
                  <div className="field">
                    <label htmlFor="agf_exp">Sales experience</label>
                    <select id="agf_exp" {...input("experience")}>
                      <option value="">Select</option>
                      <option>New to sales</option>
                      <option>1–2 years</option>
                      <option>3–5 years</option>
                      <option>5+ years</option>
                    </select>
                  </div>
                  <div className="field span-2">
                    <label>Languages</label>
                    <LanguageSelect value={d.languages} onChange={(next) => set("languages", next)} />
                  </div>
                </div>
              </Section>

              <Section icon="phone" title="Emergency contact" sub="Optional — someone we can reach if needed.">
                <div className="agf-grid three">
                  <div className="field">
                    <label htmlFor="agf_en">Name</label>
                    <input id="agf_en" placeholder="Ravi Sharma" maxLength={120} {...input("emergencyName")} />
                  </div>
                  <div className="field">
                    <label htmlFor="agf_er">Relationship</label>
                    <input id="agf_er" placeholder="Brother" maxLength={60} {...input("emergencyRelation")} />
                  </div>
                  <div className="field">
                    <label htmlFor="agf_ep">Phone</label>
                    <div className="agf-phone">
                      <span className="agf-dial">{dial || "+"}</span>
                      <input
                        id="agf_ep"
                        type="tel"
                        inputMode="numeric"
                        placeholder={mobilePlaceholder(d.country)}
                        {...input("emergencyPhone")}
                        onChange={(e) => set("emergencyPhone", limitMobile(d.country, e.target.value))}
                      />
                    </div>
                    {err("emergencyPhone")}
                  </div>
                  <div className="field span-3">
                    <label htmlFor="agf_notes">Notes for the team</label>
                    <textarea id="agf_notes" rows={2} placeholder="Anything their sponsor should know (optional)" maxLength={1000} {...input("notes")} />
                    <FieldSuggest kind="agent_notes" />
                  </div>
                </div>
              </Section>

              <div className="agf-kyc">
                <Icon name="shield" size={15} />
                <span>
                  <b>ID and payout details</b> — the agent adds their own bank details after first sign-in, so you never handle them.
                </span>
              </div>
            </div>

            <aside className="agf-side">
              <div className="agf-card">
                <div className="agf-preview">
                  <span className={`agf-av lvl-${Math.min(level, 3)}`} style={photo ? { backgroundImage: `url('${photo}')` } : undefined}>
                    {!photo && (d.name ? initials(d.name) : <Icon name="creators" size={20} />)}
                  </span>
                  <b>{d.name || "New agent"}</b>
                  <small>{d.email || "email@address.com"}</small>
                  <span className="agf-tags">
                    <i className={`stx-lvl lvl-${Math.min(level, 3)}`}>L{level}</i>
                    <i className="agf-tag">{typeLabel}</i>
                    {d.city && <i className="agf-tag">{d.city}</i>}
                  </span>
                </div>
                <div className="agf-progress">
                  <span>
                    Required details <b>{filled}/{REQUIRED.length}</b>
                  </span>
                  <i>
                    <i style={{ width: `${pct}%` }} />
                  </i>
                </div>
                <dl className="agf-facts">
                  <dt>Reports to</dt>
                  <dd>{sponsor.level === 0 ? `${sponsor.name} (you)` : sponsor.name}</dd>
                  <dt>Their commission</dt>
                  <dd>{standardPct}% standard</dd>
                  <dt>You earn on them</dt>
                  <dd>{level <= overridePcts.length ? `${overridePcts[level - 1]}% Team Sales` : `No Team Sales at L${level}`}</dd>
                  <dt>Your rate</dt>
                  <dd>{viewerPct}% · unchanged</dd>
                </dl>
              </div>
              <div className="agf-card">
                <h5>What happens next</h5>
                <ol className="agf-next">
                  <li>
                    <span>
                      <Icon name="mail" size={13} />
                    </span>
                    <p>
                      Login e-mail with a <b>one-time password</b>
                    </p>
                  </li>
                  <li>
                    <span>
                      <Icon name="lock" size={13} />
                    </span>
                    <p>
                      <b>New password required</b> on first sign-in
                    </p>
                  </li>
                  <li>
                    <span>
                      <Icon name="link" size={13} />
                    </span>
                    <p>
                      Their own <b>referral link</b> in the Sales panel
                    </p>
                  </li>
                </ol>
              </div>
              <div className="agf-actions">
                <button type="submit" className="btn btn-gold btn-block" disabled={pending}>
                  <Icon name="send" size={14} /> {pending ? "Adding agent…" : "Add agent & send login"}
                </button>
                <button type="button" className="btn btn-secondary btn-block" onClick={onClose} disabled={pending}>
                  Cancel
                </button>
              </div>
            </aside>
          </form>
        )}
      </div>
    </div>
  );
}

function AddedView({ result, onAnother, onClose }: { result: Extract<AddAgentState, { ok: true }>; onAnother: () => void; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.otp ?? "");
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="stx-sent">
      <div className="stx-sent-head">
        <span className="stx-sent-ok">
          <Icon name="check" size={22} />
        </span>
        <div>
          <b>{result.name} is in your team</b>
          <small>
            Reporting to {result.sponsorName}. {result.emailed ? `Their login e-mail went to ${result.email}.` : "The login e-mail couldn't be sent."}
          </small>
        </div>
      </div>

      {result.emailed ? (
        <div className="stx-mail">
          <div className="stx-mail-meta">
            <span>
              <b>To</b> {result.email}
            </span>
            <span>
              <b>Subject</b> Welcome to the BrandGills sales team — your login
            </span>
          </div>
          <div className="stx-mail-body">
            <div className="stx-mail-brand">
              BrandGills<i>.</i>
            </div>
            <p>It has their sign-in link, their e-mail and a one-time password that only they can see.</p>
            <p className="stx-mail-small">When they sign in, they must choose their own password before anything else opens. They show as “Awaiting first login” in your team until then — you can resend the login from their card.</p>
          </div>
        </div>
      ) : (
        <div className="stx-await" style={{ margin: 0 }}>
          <Icon name="mail" size={15} />
          <span>
            <b>Share this one-time password with {result.name.split(" ")[0]} yourself</b>
            <small>
              It&apos;s shown only once. They sign in at the BrandGills login page with {result.email} and this password, then must set their own.
            </small>
          </span>
          <div>
            <code style={{ fontSize: 15, fontWeight: 700, letterSpacing: "0.06em" }}>{result.otp}</code>
            <button type="button" className="btn btn-secondary btn-sm" onClick={copy}>
              <Icon name={copied ? "check" : "copy"} size={13} /> {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}

      {result.notes.map((n) => (
        <p key={n} className="stx-muted">
          {n}
        </p>
      ))}

      <div className="agf-done-foot">
        <button type="button" className="btn btn-secondary" onClick={onAnother}>
          <Icon name="plus" size={14} /> Add another agent
        </button>
        <button type="button" className="btn btn-gold" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}
