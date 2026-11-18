"use client";

import { startTransition, useActionState, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Icon } from "@/components/icons/Icon";
import { DatePicker } from "@/components/ui/DatePicker";
import { LanguageSelect } from "@/components/sales/team/LanguageSelect";
import { initials } from "@/components/sales/team/team-types";
import { LeadLocation } from "@/app/sales/leads/LeadLocation";
import { mobilePlaceholder } from "@/lib/phone";
import { updateSalesProfile, type SalesProfileState } from "@/lib/actions/sales-profile";

export interface SalesProfileValues {
  fullName: string;
  email: string;
  mobile: string;
  photoUrl: string | null;
  dob: string;
  gender: string;
  line1: string;
  line2: string;
  country: string;
  state: string;
  city: string;
  postal: string;
  experience: string;
  languages: string[];
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
}

const EXPERIENCE = ["New to sales", "1–2 years", "3–5 years", "5+ years"];

// Sales → My Profile: everything the member can fill in about themselves.
export function SalesProfileForm({ initial }: { initial: SalesProfileValues }) {
  const [state, action, pending] = useActionState<SalesProfileState, FormData>(updateSalesProfile, undefined);
  const [name, setName] = useState(initial.fullName);
  const [photo, setPhoto] = useState<string | null>(initial.photoUrl);
  const [photoErr, setPhotoErr] = useState<string | null>(null);
  const [languages, setLanguages] = useState<string[]>(initial.languages);
  const [country, setCountry] = useState(initial.country);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!state?.success) return;
    const show = setTimeout(() => setSaved(true), 0);
    const hide = setTimeout(() => setSaved(false), 3500);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, [state]);

  const pickPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    setPhotoErr(null);
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      e.target.value = "";
      return setPhotoErr("Choose an image file.");
    }
    if (f.size > 5 * 1024 * 1024) {
      e.target.value = "";
      return setPhotoErr("The photo must be under 5 MB.");
    }
    setPhoto(URL.createObjectURL(f));
  };
  const bad = (f: NonNullable<SalesProfileState>["field"]) => (state?.field === f ? true : undefined);
  // Sent by hand (not <form action>) so a failed save keeps everything typed in.
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };

  return (
    <form onSubmit={submit} className="sp-profile" onChange={(e) => {
        // Follow the country picked below, for the phone number hints.
        const t = e.target as unknown as HTMLSelectElement;
        if (t.id === "country") setCountry(t.value);
      }}>
      {/* Photo & name */}
      <section className="card sp-prof-sec">
        <h3>Photo &amp; name</h3>
        <div className="sp-prof-head">
          <label className="agf-photo" style={photo ? { backgroundImage: `url('${photo}')` } : undefined} aria-label="Profile photo">
            {!photo && (name ? <b>{initials(name)}</b> : <Icon name="upload" size={18} />)}
            <span>{photo ? "Change" : "Photo"}</span>
            <input type="file" name="photo" accept="image/*" hidden onChange={pickPhoto} />
          </label>
          <div className="sp-prof-grow">
            <div className="field">
              <label htmlFor="full_name">
                Full name <span className="req">*</span>
              </label>
              <input id="full_name" name="full_name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={bad("full_name")} />
            </div>
            <p className="text-xs text-muted" style={{ margin: "6px 0 0" }}>
              A clear photo helps clients and your team recognise you. JPG or PNG, up to 5 MB.
            </p>
            {(photoErr || state?.field === "photo") && <p className="sp-prof-err">{photoErr ?? state?.error}</p>}
          </div>
        </div>
      </section>

      {/* Contact */}
      <section className="card sp-prof-sec">
        <h3>Contact</h3>
        <div className="input-row">
          <div className="field">
            <label htmlFor="email">E-mail</label>
            <input id="email" value={initial.email} disabled readOnly />
            <span className="hint">Your sign-in e-mail. Ask BrandGills support to change it.</span>
          </div>
          <div className="field">
            <label htmlFor="mobile">
              Mobile number <span className="req">*</span>
            </label>
            <input id="mobile" name="mobile" inputMode="tel" required maxLength={30} defaultValue={initial.mobile} placeholder={mobilePlaceholder(country || "AE")} aria-invalid={bad("mobile")} />
          </div>
        </div>
      </section>

      {/* Address & location */}
      <section className="card sp-prof-sec">
        <h3>Address &amp; location</h3>
        <LeadLocation country={initial.country} state={initial.state} city={initial.city} />
        <div className="input-row">
          <div className="field">
            <label htmlFor="address_line1">
              Address <span className="req">*</span>
            </label>
            <input id="address_line1" name="address_line1" required maxLength={160} defaultValue={initial.line1} placeholder="Building, street" aria-invalid={bad("address_line1")} />
          </div>
          <div className="field">
            <label htmlFor="address_line2">Address line 2</label>
            <input id="address_line2" name="address_line2" maxLength={160} defaultValue={initial.line2} placeholder="Area, landmark (optional)" />
          </div>
          <div className="field">
            <label htmlFor="postal_code">PIN / postal code</label>
            <input id="postal_code" name="postal_code" maxLength={20} defaultValue={initial.postal} placeholder="Optional" />
          </div>
        </div>
      </section>

      {/* About you */}
      <section className="card sp-prof-sec">
        <h3>About you</h3>
        <div className="input-row">
          <div className="field">
            <label htmlFor="date_of_birth">Date of birth</label>
            <DatePicker name="date_of_birth" id="date_of_birth" defaultValue={initial.dob} openToYear invalid={bad("date_of_birth")} />
          </div>
          <div className="field">
            <label htmlFor="gender">Gender</label>
            <select id="gender" name="gender" defaultValue={initial.gender}>
              <option value="">Prefer not to say</option>
              <option>Female</option>
              <option>Male</option>
              <option>Other</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="experience">Sales experience</label>
            <select id="experience" name="experience" defaultValue={initial.experience}>
              <option value="">Select</option>
              {EXPERIENCE.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <label>Languages you speak</label>
          <LanguageSelect value={languages} onChange={setLanguages} />
          {languages.map((l) => (
            <input key={l} type="hidden" name="languages" value={l} />
          ))}
        </div>
      </section>

      {/* Emergency contact */}
      <section className="card sp-prof-sec">
        <h3>Emergency contact</h3>
        <div className="input-row">
          <div className="field">
            <label htmlFor="emergency_name">Name</label>
            <input id="emergency_name" name="emergency_name" maxLength={80} defaultValue={initial.emergencyName} />
          </div>
          <div className="field">
            <label htmlFor="emergency_relation">Relation</label>
            <input id="emergency_relation" name="emergency_relation" maxLength={40} defaultValue={initial.emergencyRelation} placeholder="e.g. Brother" />
          </div>
          <div className="field">
            <label htmlFor="emergency_phone">Number</label>
            <input id="emergency_phone" name="emergency_phone" inputMode="tel" maxLength={30} defaultValue={initial.emergencyPhone} placeholder={mobilePlaceholder(country || "AE")} aria-invalid={bad("emergency_phone")} />
          </div>
        </div>
      </section>

      <div className="sp-prof-bar">
        <span className={state?.error && state.field !== "photo" ? "sp-prof-err" : "text-xs text-muted"} role="status">
          {state?.error && state.field !== "photo" ? state.error : saved ? "Profile saved." : "Fields with * are needed."}
        </span>
        <button type="submit" className="btn btn-gold" disabled={pending}>
          <Icon name="check" size={14} /> {pending ? "Saving…" : "Save profile"}
        </button>
      </div>
    </form>
  );
}
