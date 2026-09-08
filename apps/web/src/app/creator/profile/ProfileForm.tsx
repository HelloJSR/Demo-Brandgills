"use client";

import { useActionState, useState } from "react";
import { updateCreatorProfile, type ActionState } from "./actions";
import { Icon } from "@/components/icons/Icon";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import type { CreatorProfile } from "@brandgills/shared";

const AGE_BAND_LABELS = ["18-24", "25-34", "35-44", "45+"];

function PhotoField({
  label,
  hint,
  name,
  removeName,
  currentUrl,
  previewClassName,
}: {
  label: string;
  hint: string;
  name: string;
  removeName: string;
  currentUrl: string | null | undefined;
  previewClassName: string;
}) {
  const [preview, setPreview] = useState<string | null>(currentUrl ?? null);
  const [remove, setRemove] = useState(false);
  const hasImage = !!preview && !remove;

  return (
    <div className="photo-upload-field">
      <span>{label}</span>
      <label
        htmlFor={name}
        className={`photo-dropzone ${previewClassName}${hasImage ? " has-image" : ""}`}
        style={hasImage ? { backgroundImage: `url('${preview}')` } : undefined}
      >
        {hasImage ? (
          <span className="photo-dropzone-hint">
            <Icon name="upload" size={16} />
            Change
          </span>
        ) : (
          <span className="photo-dropzone-hint">
            <Icon name="upload" size={18} />
            Upload
          </span>
        )}
        <input
          id={name}
          name={name}
          type="file"
          accept="image/*"
          className="visually-hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setRemove(false);
            const reader = new FileReader();
            reader.onload = () => setPreview(reader.result as string);
            reader.readAsDataURL(file);
          }}
        />
      </label>
      <div className="hint">{hint}</div>
      {currentUrl && (
        <label className="checkbox-row">
          <input
            type="checkbox"
            name={removeName}
            checked={remove}
            onChange={(e) => {
              setRemove(e.target.checked);
              setPreview(e.target.checked ? null : (currentUrl ?? null));
            }}
          />
          Remove current photo
        </label>
      )}
    </div>
  );
}

export function ProfileForm({ creatorProfile, country }: { creatorProfile: CreatorProfile | null; country: string | null }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(updateCreatorProfile, undefined);
  const ageBandValue = (label: string) => creatorProfile?.age_bands?.find((b) => b.k === label)?.v ?? "";

  return (
    <form action={formAction}>
      {state?.error && <div className="auth-error">{state.error}</div>}
      {state?.success && (
        <div className="badge badge-success mb-16" style={{ display: "flex" }}>
          {state.success}
        </div>
      )}

      <div className="form-section">
        <div className="form-section-title">
          <span className="section-kicker">Photos</span>
          <h4>Profile photo &amp; cover banner</h4>
        </div>
        <div className="photo-upload-grid">
          <PhotoField
            label="Profile Photo"
            hint="Square photo, up to 5MB."
            name="avatar_photo"
            removeName="remove_avatar"
            currentUrl={creatorProfile?.avatar_url}
            previewClassName="avatar-preview"
          />
          <PhotoField
            label="Cover Photo"
            hint="Wide banner shown behind your header, up to 5MB."
            name="cover_photo"
            removeName="remove_cover"
            currentUrl={creatorProfile?.cover_url}
            previewClassName="cover-preview"
          />
        </div>
      </div>

      <div className="form-section">
        <div className="form-section-title">
          <span className="section-kicker">About You</span>
          <h4>Bio &amp; story</h4>
        </div>
        <div className="field">
          <label htmlFor="bio">Short Bio</label>
          <input id="bio" name="bio" type="text" defaultValue={creatorProfile?.bio ?? ""} placeholder="One line about you" />
        </div>
        <div className="field">
          <label htmlFor="about">About</label>
          <textarea id="about" name="about" defaultValue={creatorProfile?.about ?? ""} placeholder="Tell brands about your content, audience and style" />
        </div>
        <div className="field">
          <label htmlFor="trust_line">Trust Line</label>
          <input
            id="trust_line"
            name="trust_line"
            type="text"
            defaultValue={creatorProfile?.trust_line ?? ""}
            placeholder="Trusted by 18+ premium brands"
          />
        </div>
      </div>

      <div className="form-section">
        <div className="form-section-title">
          <span className="section-kicker">Categories &amp; Reach</span>
          <h4>Niche, languages &amp; location</h4>
        </div>
        <div className="input-row">
          <div className="field">
            <label htmlFor="categories">Categories</label>
            <input
              id="categories"
              name="categories"
              type="text"
              defaultValue={(creatorProfile?.categories ?? []).join(", ")}
              placeholder="Beauty, Technology, Food"
            />
            <div className="hint">Comma-separated.</div>
          </div>
          <div className="field">
            <label htmlFor="languages">Languages</label>
            <input
              id="languages"
              name="languages"
              type="text"
              defaultValue={(creatorProfile?.languages ?? []).join(", ")}
              placeholder="English, Hindi"
            />
            <div className="hint">Comma-separated.</div>
          </div>
        </div>
        <div className="input-row">
          <div className="field">
            <label htmlFor="location">Location</label>
            <input id="location" name="location" type="text" defaultValue={creatorProfile?.location ?? ""} placeholder="Mumbai, India" />
          </div>
          <div className="field">
            <label htmlFor="country">Country</label>
            <select id="country" name="country" defaultValue={country ?? "IN"}>
              {COUNTRY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
            <div className="hint">Sets which currency amounts are shown in.</div>
          </div>
        </div>
      </div>

      <div className="form-section">
        <div className="form-section-title">
          <span className="section-kicker">Pricing &amp; Availability</span>
          <h4>What brands see when they reach out</h4>
        </div>
        <div className="input-row">
          <div className="field">
            <label htmlFor="price_from">Starting Price (₹)</label>
            <input id="price_from" name="price_from" type="number" min="0" defaultValue={creatorProfile?.price_from ?? ""} placeholder="5000" />
          </div>
          <div className="field">
            <label htmlFor="availability">Availability</label>
            <select id="availability" name="availability" defaultValue={creatorProfile?.availability ?? "Available"}>
              <option value="Available">Available</option>
              <option value="Busy">Busy</option>
              <option value="Not Available">Not Available</option>
            </select>
          </div>
        </div>
        <label className="checkbox-row">
          <input type="checkbox" name="is_public" defaultChecked={creatorProfile?.is_public ?? true} />
          Make my profile publicly searchable
        </label>
      </div>

      <div className="form-section">
        <div className="form-section-title">
          <span className="section-kicker">Audience Insights (optional)</span>
          <h4>Helps brands see who you reach</h4>
        </div>
        <div className="field">
          <label htmlFor="top_cities">Top Audience Cities</label>
          <input
            id="top_cities"
            name="top_cities"
            type="text"
            defaultValue={(creatorProfile?.top_cities ?? []).join(", ")}
            placeholder="Mumbai, Pune, Delhi, Bengaluru"
          />
          <div className="hint">Comma-separated.</div>
        </div>
        <div className="field">
          <label htmlFor="gender_female_pct">Female Audience %</label>
          <input
            id="gender_female_pct"
            name="gender_female_pct"
            type="number"
            min="0"
            max="100"
            defaultValue={creatorProfile?.gender_female_pct ?? ""}
            placeholder="78"
            style={{ maxWidth: 160 }}
          />
          <div className="hint">From your platform insights (Instagram/YouTube analytics).</div>
        </div>
        <div className="field">
          <label>Age Band Split (%)</label>
          <div className="input-row" style={{ flexWrap: "wrap" }}>
            {AGE_BAND_LABELS.map((label) => (
              <div key={label} style={{ flex: "1 1 100px" }}>
                <input
                  name={`age_band_${label}`}
                  type="number"
                  min="0"
                  max="100"
                  defaultValue={ageBandValue(label)}
                  placeholder={label}
                  aria-label={`Age ${label}`}
                />
                <div className="hint" style={{ textAlign: "center" }}>
                  {label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <button className="btn btn-gold mt-16" type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save Profile"}
      </button>
    </form>
  );
}
