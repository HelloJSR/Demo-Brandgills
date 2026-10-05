"use client";

import { useActionState, useState } from "react";
import { updateCreatorProfile, type ActionState } from "./actions";
import { FieldCount, FormSectionTitle, ProfileHeaderPhotos, TipChips } from "@/components/ui/ProfileFormParts";
import { AudienceFields, ChipsField, SegmentedField, SwitchField } from "@/components/ui/ProfileFormFields";
import { CAMPAIGN_CATEGORIES, CAMPAIGN_LANGUAGES } from "@brandgills/shared";
import { REGIONS, countryName } from "@/lib/geo-regions";
import { currencyForCountry, inrToLocal } from "@/lib/currency";
import { CountrySelect } from "@/components/ui/CountrySelect";
import type { CreatorProfile } from "@brandgills/shared";
import { AiTextarea } from "@/components/ai/AiTextarea";

const CATEGORY_SUGGESTIONS = CAMPAIGN_CATEGORIES.filter((c) => c !== "Other");

// "City, Country" suggestions for the Location box (and the audience cities).
const CITY_SUGGESTIONS: string[] = Object.entries(REGIONS).flatMap(([code, states]) =>
  Object.values(states)
    .flat()
    .map((city) => `${city}, ${countryName(code)}`),
);
const AUDIENCE_CITY_SUGGESTIONS = ["Dubai", "Abu Dhabi", "Sharjah", "Mumbai", "Delhi", "Bengaluru", "Pune", "Hyderabad", "Chennai"];

const ABOUT_TIPS = [
  { label: "Mentions your niche", test: /\b(beauty|skincare|fashion|tech|gadget|food|travel|fitness|lifestyle|gaming|finance|education|music|parenting|health|home|creator|niche)/i },
  { label: "Mentions your audience", test: /\b(audience|followers?|subscribers?|viewers?|community|readers?|\d+\s?k\b|\d+%)/i },
  { label: "Names past brands", test: /\b(worked with|brands? like|collaborated|partnered|campaigns? for|clients?)\b/i },
  { label: "Describes your content style", test: /\b(reels?|videos?|shorts?|stories|posts?|reviews?|tutorials?|unboxing|vlogs?|photography|storytelling|authentic|honest)/i },
];

export function ProfileForm({
  creatorProfile,
  country,
  displayName = "",
}: {
  creatorProfile: CreatorProfile | null;
  country: string | null;
  /** Shown in the live header at the top of the form. */
  displayName?: string;
}) {
  const [bio, setBio] = useState(creatorProfile?.bio ?? "");
  const [about, setAbout] = useState(creatorProfile?.about ?? "");
  const [state, formAction, pending] = useActionState<ActionState, FormData>(updateCreatorProfile, undefined);
  const [selectedCountry, setSelectedCountry] = useState(country ?? "AE");

  return (
    <form action={formAction}>
      {state?.error && <div className="auth-error">{state.error}</div>}
      {state?.success && (
        <div className="badge badge-success mb-16" style={{ display: "flex" }}>
          {state.success}
        </div>
      )}

      <div className="form-section">
        <FormSectionTitle icon="image" kicker={"Photos"} title={"Profile photo & cover banner"} />
        <ProfileHeaderPhotos
          coverName="cover_photo"
          photoName="avatar_photo"
          removeCoverName="remove_cover"
          removePhotoName="remove_avatar"
          coverUrl={creatorProfile?.cover_url}
          photoUrl={creatorProfile?.avatar_url}
          displayName={displayName}
          subtitle={[creatorProfile?.categories?.[0], creatorProfile?.location].filter(Boolean).join(" · ") || undefined}
          photoLabel="Profile photo"
        />
      </div>

      <div className="form-section">
        <FormSectionTitle icon="creators" kicker={"About You"} title={"Bio & story"} />
        <div className="field">
          <label className="fl" htmlFor="bio">
            Short Bio <FieldCount value={bio} max={80} />
          </label>
          <input id="bio" name="bio" type="text" value={bio} onChange={(e) => setBio(e.target.value)} placeholder="One line about you" />
          <div className="hint">One line shown under your name.</div>
        </div>
        <div className="field">
          <label className="fl" htmlFor="trust_line">
            Trust Line <span className="fl-opt">optional</span>
          </label>
          <input
            id="trust_line"
            name="trust_line"
            type="text"
            defaultValue={creatorProfile?.trust_line ?? ""}
            placeholder="Trusted by 18+ premium brands"
          />
          <div className="hint">Social proof brands see first.</div>
        </div>
        <div className="field is-bio">
          <label className="fl" htmlFor="about">
            About <FieldCount value={about} max={600} aim={300} />
          </label>
          <AiTextarea
            id="about"
            name="about"
            rows={6}
            value={about}
            onChange={(e) => setAbout(e.target.value)}
            placeholder="Tell brands about your content, audience and style"
          />
          <TipChips text={about} checks={ABOUT_TIPS} />
        </div>
      </div>

      <div className="form-section">
        <FormSectionTitle icon="target" kicker="Categories & Reach" title="Niche, languages & location" />
        <ChipsField
          id="categories"
          name="categories"
          label="Categories"
          initial={creatorProfile?.categories ?? []}
          suggestions={CATEGORY_SUGGESTIONS}
          max={5}
          placeholder="Beauty, Technology, Food"
          hint="Type and press Enter, or tap a suggestion. Brands filter creators by these."
        />
        <ChipsField
          id="languages"
          name="languages"
          label="Languages"
          initial={creatorProfile?.languages ?? []}
          suggestions={CAMPAIGN_LANGUAGES}
          suggestionsLabel="Add:"
          placeholder="English, Hindi"
        />
        <div className="field">
          <label htmlFor="location">Location</label>
          <input id="location" name="location" type="text" list="location-suggestions" defaultValue={creatorProfile?.location ?? ""} placeholder="Mumbai, India" autoComplete="off" />
          <datalist id="location-suggestions">
            {CITY_SUGGESTIONS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <div className="hint">Start typing a city — suggestions appear as you type.</div>
        </div>
        <div className="field">
          <label htmlFor="country">Country</label>
          <CountrySelect id="country" name="country" value={selectedCountry} onChange={setSelectedCountry} />
          <div className="hint">Sets which currency amounts are shown in — {currencyForCountry(selectedCountry).code}.</div>
        </div>
      </div>

      <div className="form-section">
        <FormSectionTitle icon="wallet" kicker="Pricing & Availability" title="What brands see when they reach out" />
        <div className="field">
          <label className="fl" htmlFor="price_from">
            Starting Price <em className="fc">per post</em>
          </label>
          <div className="price-input">
            <span>{currencyForCountry(country).code}</span>
            <input
              id="price_from"
              name="price_from"
              type="number"
              min="0"
              step="0.01"
              defaultValue={creatorProfile?.price_from ? inrToLocal(creatorProfile.price_from, country) : ""}
              placeholder="5000"
            />
          </div>
          <div className="hint">The lowest price a brand will see on your card.</div>
        </div>
        <SegmentedField
          name="availability"
          label="Availability"
          defaultValue={creatorProfile?.availability ?? "Available"}
          options={[
            { value: "Available", label: "Available" },
            { value: "Busy", label: "Busy" },
            { value: "Not Available", label: "Not Available" },
          ]}
          hint="Shown as a badge on your profile."
        />
        <SwitchField
          name="is_public"
          title="Make my profile publicly searchable"
          hint="Your profile appears in Discovery and AI recommendations. Turn off to hide it."
          defaultChecked={creatorProfile?.is_public ?? true}
        />
      </div>

      <div className="form-section">
        <FormSectionTitle icon="users" kicker="Audience Insights (optional)" title="Helps brands see who you reach" />
        <ChipsField
          id="top_cities"
          name="top_cities"
          label="Top Audience Cities"
          initial={creatorProfile?.top_cities ?? []}
          suggestions={AUDIENCE_CITY_SUGGESTIONS}
          suggestionsLabel="Add:"
          max={5}
          placeholder="Mumbai, Pune, Delhi, Bengaluru"
        />
        <AudienceFields femalePct={creatorProfile?.gender_female_pct ?? null} ageBands={creatorProfile?.age_bands ?? null} />
      </div>

      <button className="btn btn-gold mt-16" type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save Profile"}
      </button>
    </form>
  );
}
