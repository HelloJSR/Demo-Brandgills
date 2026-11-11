"use client";

import { useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { DEFAULT_RATE, ME, OVERRIDES, initials, type Member } from "./data";
import { SentView } from "./flows";

// Temporary prototype — "Add a sales agent" as one full form (no steps):
// personal, address, work and emergency details on the left, a live preview
// of the new agent with rates and what happens next on the right.

export interface AgentDraft {
  name: string;
  email: string;
  phone: string;
  dob: string;
  gender: string;
  photo: string | null;
  line1: string;
  line2: string;
  city: string;
  state: string;
  country: string;
  postal: string;
  sponsorId: string;
  territory: string;
  joining: string;
  type: string;
  languages: string[];
  experience: string;
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
  notes: string;
}

const COUNTRIES = ["United Arab Emirates", "India", "Saudi Arabia", "Qatar", "Oman", "Kuwait", "Bahrain", "United Kingdom", "United States"];
const LANGUAGES = ["English", "Arabic", "Hindi", "Urdu", "Malayalam", "Tagalog"];
const REQUIRED: (keyof AgentDraft)[] = ["name", "email", "phone", "line1", "city", "state", "country", "sponsorId", "joining", "type"];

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
  members,
  depthOf,
  onAdd,
  onClose,
  onPreviewLogin,
}: {
  startSponsor: string;
  members: Member[];
  depthOf: (id: string) => number;
  onAdd: (d: AgentDraft) => Member;
  onClose: () => void;
  onPreviewLogin: (m: Member) => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const [d, setD] = useState<AgentDraft>({
    name: "",
    email: "",
    phone: "",
    dob: "",
    gender: "",
    photo: null,
    line1: "",
    line2: "",
    city: "",
    state: "",
    country: "United Arab Emirates",
    postal: "",
    sponsorId: startSponsor,
    territory: "",
    joining: today,
    type: "Full-time",
    languages: ["English"],
    experience: "",
    emergencyName: "",
    emergencyRelation: "",
    emergencyPhone: "",
    notes: "",
  });
  const [errors, setErrors] = useState<Partial<Record<keyof AgentDraft, string>>>({});
  const [created, setCreated] = useState<Member | null>(null);

  const sponsors = [{ id: "me", name: `${ME.name} (you)`, level: 0 }, ...members.filter((m) => m.status === "active").map((m) => ({ id: m.id, name: m.name, level: depthOf(m.id) }))];
  const sponsor = sponsors.find((s) => s.id === d.sponsorId) ?? sponsors[0];
  const level = sponsor.level + 1;
  const filled = REQUIRED.filter((k) => String(d[k] ?? "").trim()).length;
  const pct = Math.round((filled / REQUIRED.length) * 100);

  const set = <K extends keyof AgentDraft>(k: K, v: AgentDraft[K]) => {
    setD((x) => ({ ...x, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const input = (k: keyof AgentDraft) => ({
    value: String(d[k] ?? ""),
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => set(k, e.target.value as never),
    "aria-invalid": errors[k] ? true : undefined,
    className: errors[k] ? "is-err" : undefined,
  });
  const err = (k: keyof AgentDraft) => (errors[k] ? <div className="agf-err">{errors[k]}</div> : null);
  const pickPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => set("photo", r.result as string);
    r.readAsDataURL(f);
  };
  const toggleLang = (l: string) => set("languages", d.languages.includes(l) ? d.languages.filter((x) => x !== l) : [...d.languages, l]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Partial<Record<keyof AgentDraft, string>> = {};
    for (const k of REQUIRED) if (!String(d[k] ?? "").trim()) next[k] = "Required";
    if (d.email && !/^\S+@\S+\.\S+$/.test(d.email.trim())) next.email = "Enter a valid e-mail — the login details go here.";
    if (d.phone && d.phone.replace(/\D/g, "").length < 8) next.phone = "Enter a full mobile number.";
    setErrors(next);
    if (Object.keys(next).length) {
      // Wait for the error state to render before focusing the first invalid field.
      setTimeout(() => document.querySelector<HTMLElement>(".agf [aria-invalid='true']")?.focus(), 0);
      return;
    }
    setCreated(onAdd({ ...d, name: d.name.trim(), email: d.email.trim() }));
  };

  return (
    <div className="agf-wrap" role="dialog" aria-label="Add a sales agent">
      <div className="agf">
        <header className="agf-head">
          <div>
            <span className="agf-kicker">
              <Icon name="sales" size={12} /> Sales team
            </span>
            <h2>{created ? "Login details sent" : "Add a sales agent"}</h2>
            <p>{created ? "They're in your team — here's what they received." : "Fill in their details once. They get a login e-mail with a one-time password and set their own password on first sign-in."}</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </header>

        {created ? (
          <div className="agf-sent">
            <SentView member={created} sponsorName={sponsor.name} onClose={onClose} onPreviewLogin={() => onPreviewLogin(created)} />
          </div>
        ) : (
          <form className="agf-body" onSubmit={submit} noValidate>
            <div className="agf-main">
              <Section icon="creators" title="Personal details" sub="Who the agent is and how to reach them.">
                <div className="agf-person">
                  <label className="agf-photo" style={d.photo ? { backgroundImage: `url('${d.photo}')` } : undefined}>
                    {!d.photo && (d.name ? <b>{initials(d.name)}</b> : <Icon name="upload" size={18} />)}
                    <span>{d.photo ? "Change" : "Photo"}</span>
                    <input type="file" accept="image/*" className="visually-hidden" onChange={pickPhoto} />
                  </label>
                  <div className="agf-grid">
                    <div className="field span-2">
                      <label htmlFor="agf_name">
                        Full name <span className="req">*</span>
                      </label>
                      <input id="agf_name" placeholder="Aditi Sharma" autoComplete="off" {...input("name")} />
                      {err("name")}
                    </div>
                    <div className="field">
                      <label htmlFor="agf_email">
                        E-mail <span className="req">*</span>
                      </label>
                      <input id="agf_email" type="email" placeholder="aditi@email.com" {...input("email")} />
                      {err("email") ?? <div className="hint">Login details are sent here.</div>}
                    </div>
                    <div className="field">
                      <label htmlFor="agf_phone">
                        Mobile <span className="req">*</span>
                      </label>
                      <input id="agf_phone" type="tel" placeholder="+971 50 123 4567" {...input("phone")} />
                      {err("phone")}
                    </div>
                    <div className="field">
                      <label htmlFor="agf_dob">Date of birth</label>
                      <input id="agf_dob" type="date" max={today} {...input("dob")} />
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
                    <input id="agf_l1" placeholder="Flat / building, street" {...input("line1")} />
                    {err("line1")}
                  </div>
                  <div className="field span-2">
                    <label htmlFor="agf_l2">Address line 2</label>
                    <input id="agf_l2" placeholder="Area, landmark (optional)" {...input("line2")} />
                  </div>
                  <div className="field">
                    <label htmlFor="agf_city">
                      City <span className="req">*</span>
                    </label>
                    <input id="agf_city" placeholder="Dubai" {...input("city")} />
                    {err("city")}
                  </div>
                  <div className="field">
                    <label htmlFor="agf_state">
                      State / Emirate <span className="req">*</span>
                    </label>
                    <input id="agf_state" placeholder="Dubai" {...input("state")} />
                    {err("state")}
                  </div>
                  <div className="field">
                    <label htmlFor="agf_country">
                      Country <span className="req">*</span>
                    </label>
                    <select id="agf_country" {...input("country")}>
                      {COUNTRIES.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="agf_postal">PO Box / Postal code</label>
                    <input id="agf_postal" placeholder="12345" {...input("postal")} />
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
                          {s.name} — new agent will be L{s.level + 1}
                          {s.level + 1 <= OVERRIDES.length ? ` · earns you ${OVERRIDES[s.level]}%` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="agf_join">
                      Joining date <span className="req">*</span>
                    </label>
                    <input id="agf_join" type="date" {...input("joining")} />
                  </div>
                  <div className="field">
                    <label>
                      Engagement <span className="req">*</span>
                    </label>
                    <div className="agf-seg">
                      {["Full-time", "Part-time", "Freelance"].map((t) => (
                        <button type="button" key={t} className={d.type === t ? "on" : ""} onClick={() => set("type", t)}>
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="agf_terr">Territory / area</label>
                    <input id="agf_terr" placeholder="e.g. Dubai Marina, JLT" {...input("territory")} />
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
                    <div className="agf-chips">
                      {LANGUAGES.map((l) => (
                        <button type="button" key={l} className={d.languages.includes(l) ? "on" : ""} aria-pressed={d.languages.includes(l)} onClick={() => toggleLang(l)}>
                          {d.languages.includes(l) && <Icon name="check" size={11} />} {l}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </Section>

              <Section icon="phone" title="Emergency contact" sub="Optional — someone we can reach if needed.">
                <div className="agf-grid three">
                  <div className="field">
                    <label htmlFor="agf_en">Name</label>
                    <input id="agf_en" placeholder="Ravi Sharma" {...input("emergencyName")} />
                  </div>
                  <div className="field">
                    <label htmlFor="agf_er">Relationship</label>
                    <input id="agf_er" placeholder="Brother" {...input("emergencyRelation")} />
                  </div>
                  <div className="field">
                    <label htmlFor="agf_ep">Phone</label>
                    <input id="agf_ep" type="tel" placeholder="+971 55 000 0000" {...input("emergencyPhone")} />
                  </div>
                  <div className="field span-3">
                    <label htmlFor="agf_notes">Notes for the team</label>
                    <textarea id="agf_notes" rows={2} placeholder="Anything their sponsor should know (optional)" {...input("notes")} />
                  </div>
                </div>
              </Section>

              <div className="agf-kyc">
                <Icon name="shield" size={15} />
                <span>
                  <b>ID and payout details</b> — the agent adds their own government ID and bank / UPI / IBAN after first sign-in, so you never handle them.
                </span>
              </div>
            </div>

            <aside className="agf-side">
              <div className="agf-card">
                <div className="agf-preview">
                  <span className={`agf-av lvl-${Math.min(level, 3)}`} style={d.photo ? { backgroundImage: `url('${d.photo}')` } : undefined}>
                    {!d.photo && (d.name ? initials(d.name) : <Icon name="creators" size={20} />)}
                  </span>
                  <b>{d.name || "New agent"}</b>
                  <small>{d.email || "email@address.com"}</small>
                  <span className="agf-tags">
                    <i className={`stx-lvl lvl-${Math.min(level, 3)}`}>L{level}</i>
                    <i className="agf-tag">{d.type}</i>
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
                  <dd>{sponsor.name}</dd>
                  <dt>Their commission</dt>
                  <dd>{DEFAULT_RATE}% standard</dd>
                  <dt>You earn on them</dt>
                  <dd>{level <= OVERRIDES.length ? `${OVERRIDES[level - 1]}% override` : `No override at L${level}`}</dd>
                  <dt>Your rate</dt>
                  <dd>{ME.commission}% · unchanged</dd>
                </dl>
              </div>
              <div className="agf-card">
                <h5>What happens next</h5>
                <ol className="agf-next">
                  <li>
                    <span>
                      <Icon name="mail" size={13} />
                    </span>
                    <p>Login e-mail with a <b>one-time password</b></p>
                  </li>
                  <li>
                    <span>
                      <Icon name="lock" size={13} />
                    </span>
                    <p><b>New password required</b> on first sign-in</p>
                  </li>
                  <li>
                    <span>
                      <Icon name="link" size={13} />
                    </span>
                    <p>Their own <b>referral link</b> in the Sales panel</p>
                  </li>
                </ol>
              </div>
              <div className="agf-actions">
                <button type="submit" className="btn btn-gold btn-block">
                  <Icon name="send" size={14} /> Add agent &amp; send login
                </button>
                <button type="button" className="btn btn-secondary btn-block" onClick={onClose}>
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
