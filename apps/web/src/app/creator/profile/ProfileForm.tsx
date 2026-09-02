"use client";

import { useActionState, useState } from "react";
import { updateCreatorProfile, type ActionState } from "./actions";
import type { CreatorProfile } from "@brandgills/shared";

const AGE_BAND_LABELS = ["18-24", "25-34", "35-44", "45+"];

export function ProfileForm({ creatorProfile }: { creatorProfile: CreatorProfile | null }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(updateCreatorProfile, undefined);
  const ageBandValue = (label: string) => creatorProfile?.age_bands?.find((b) => b.k === label)?.v ?? "";
  const [preview, setPreview] = useState<string | null>(creatorProfile?.cover_url ?? null);
  const [removeCover, setRemoveCover] = useState(false);

  return (
    <form action={formAction}>
      {state?.error && <div className="auth-error">{state.error}</div>}
      {state?.success && (
        <div className="badge badge-success mb-16" style={{ display: "flex" }}>
          {state.success}
        </div>
      )}

      <div className="field">
        <label htmlFor="bio">Short Bio</label>
        <input id="bio" name="bio" type="text" defaultValue={creatorProfile?.bio ?? ""} placeholder="One line about you" />
      </div>
      <div className="field">
        <label htmlFor="about">About</label>
        <textarea id="about" name="about" defaultValue={creatorProfile?.about ?? ""} placeholder="Tell brands about your content, audience and style" />
      </div>
      <div className="field">
        <label htmlFor="cover_photo">Cover Photo</label>
        {preview && !removeCover && (
          <div
            className="img-placeholder mb-8"
            style={{ width: "100%", height: 140, borderRadius: "var(--radius-sm)", backgroundImage: `url('${preview}')`, backgroundSize: "cover", backgroundPosition: "center" }}
          />
        )}
        <input
          id="cover_photo"
          name="cover_photo"
          type="file"
          accept="image/*"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setRemoveCover(false);
            const reader = new FileReader();
            reader.onload = () => setPreview(reader.result as string);
            reader.readAsDataURL(file);
          }}
        />
        <div className="hint">JPG or PNG, up to 5MB — shown behind your profile header.</div>
        {creatorProfile?.cover_url && (
          <label className="checkbox-row mt-8">
            <input
              type="checkbox"
              name="remove_cover"
              checked={removeCover}
              onChange={(e) => {
                setRemoveCover(e.target.checked);
                if (e.target.checked) setPreview(null);
                else setPreview(creatorProfile?.cover_url ?? null);
              }}
            />
            Remove current cover photo
          </label>
        )}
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
          <label htmlFor="price_from">Starting Price (₹)</label>
          <input id="price_from" name="price_from" type="number" min="0" defaultValue={creatorProfile?.price_from ?? ""} placeholder="5000" />
        </div>
      </div>
      <div className="input-row">
        <div className="field">
          <label htmlFor="availability">Availability</label>
          <select id="availability" name="availability" defaultValue={creatorProfile?.availability ?? "Available"}>
            <option value="Available">Available</option>
            <option value="Busy">Busy</option>
            <option value="Not Available">Not Available</option>
          </select>
        </div>
        <div className="field" style={{ display: "flex", alignItems: "flex-end" }}>
          <label className="checkbox-row" style={{ marginBottom: 10 }}>
            <input type="checkbox" name="is_public" defaultChecked={creatorProfile?.is_public ?? true} />
            Make my profile publicly searchable
          </label>
        </div>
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

      <button className="btn btn-gold" type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save Profile"}
      </button>
    </form>
  );
}
