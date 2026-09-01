"use client";

import { useActionState } from "react";
import { updateCreatorProfile, type ActionState } from "./actions";
import type { CreatorProfile } from "@brandgills/shared";

export function ProfileForm({ creatorProfile }: { creatorProfile: CreatorProfile | null }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(updateCreatorProfile, undefined);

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

      <button className="btn btn-gold" type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save Profile"}
      </button>
    </form>
  );
}
