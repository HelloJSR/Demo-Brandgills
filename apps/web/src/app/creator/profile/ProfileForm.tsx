"use client";

import { useActionState, useState } from "react";
import { CountrySelect } from "@/components/ui/CountrySelect";
import { updateCreatorProfile, type ActionState } from "./actions";
import { FieldCount, FormSectionTitle, LockedField, ProfileHeaderPhotos, TipChips } from "@/components/ui/ProfileFormParts";
import { AudienceFields, ChipsField, SegmentedField, SwitchField } from "@/components/ui/ProfileFormFields";
import { CAMPAIGN_LANGUAGES } from "@brandgills/shared";
import { countryName } from "@/lib/geo-regions";
import { LocationChips, LocationSelect } from "@/components/ui/LocationSelect";
import { currencyForCountry, inrToLocal } from "@/lib/currency";
import type { CreatorProfile } from "@brandgills/shared";
import { RichTextEditor } from "@/components/ui/RichTextEditor";
import { CREATOR_ABOUT_TEMPLATES } from "@/lib/editor-templates";
import { FieldSuggest } from "@/components/ui/FieldSuggest";



// Locked fields are changed by the admin: this opens a pre-filled support ticket.
const changeRequest = (subject: string, message: string) => `/creator/support?category=account&subject=${encodeURIComponent(subject)}&message=${encodeURIComponent(message)}`;

const ABOUT_TIPS = [
  { label: "Mentions your niche", test: /\b(beauty|skincare|fashion|tech|gadget|food|travel|fitness|lifestyle|gaming|finance|education|music|parenting|health|home|creator|niche)/i },
  { label: "Mentions your audience", test: /\b(audience|followers?|subscribers?|viewers?|community|readers?|\d+\s?k\b|\d+%)/i },
  { label: "Names past brands", test: /\b(worked with|brands? like|collaborated|partnered|campaigns? for|clients?)\b/i },
  { label: "Describes your content style", test: /\b(reels?|videos?|shorts?|stories|posts?|reviews?|tutorials?|unboxing|vlogs?|photography|storytelling|authentic|honest)/i },
];

export function ProfileForm({
  niches,
  creatorProfile,
  country,
  displayName = "",
  username = null,
}: {
  /** Admin → Niches: suggested when choosing categories. */
  niches: string[];
  creatorProfile: CreatorProfile | null;
  country: string | null;
  /** Shown in the live header at the top of the form. */
  displayName?: string;
  /** Locked — one identity per account. */
  username?: string | null;
}) {
  const [bio, setBio] = useState(creatorProfile?.bio ?? "");
  const [about, setAbout] = useState(creatorProfile?.about ?? "");
  const [nationality, setNationality] = useState(creatorProfile?.nationality ?? "");
  const [state, formAction, pending] = useActionState<ActionState, FormData>(updateCreatorProfile, undefined);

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
        <LockedField
          label="Username"
          value={username ? `@${username}` : ""}
          hint="Your username is your identity on BrandGills — one creator, one account. To use a different identity you need to create a new account."
          requestHref={changeRequest("Account / identity change", "I want to change my identity. Please tell me how to close this account and move to a new one. New username: ")}
          requestLabel="Contact support"
        />
        <LockedField label="Name" value={displayName} hint="Your name can't be edited here." requestHref={changeRequest("Name change request", "I'd like to change my name to: ")} />
        <div className="field">
          <label className="fl" htmlFor="bio">
            Short Bio <FieldCount value={bio} max={80} />
          </label>
          <input id="bio" name="bio" type="text" value={bio} onChange={(e) => setBio(e.target.value)} placeholder="One line about you" />
          <FieldSuggest kind="creator_bio" starters />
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
            About <FieldCount value={about} max={3000} aim={300} />
          </label>
          <RichTextEditor
            id="about" suggest="creator_about"
            name="about"
            rows={6}
            maxLength={3000}
            value={about}
            onValueChange={setAbout}
            templates={CREATOR_ABOUT_TEMPLATES}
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
          suggestions={niches}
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
          <label htmlFor="nationality">Nationality</label>
          <CountrySelect id="nationality" name="nationality" value={nationality} onChange={setNationality} placeholder="Select your nationality" />
          <div className="hint">Brands can search creators by nationality. It can be different from the country you live in.</div>
        </div>
        <LockedField
          label="Country"
          value={country ? countryName(country) : ""}
          hint={`The country you registered with. It sets your currency — ${currencyForCountry(country).code}. To change it, send a request to the admin.`}
          requestHref={changeRequest("Country change request", `I'd like to change my country from ${country ? countryName(country) : "my current country"} to: `)}
        />
        {creatorProfile?.location ? (
          <LockedField
            label="State / City"
            value={creatorProfile.location}
            hint="Locked. To change it, send a request to the admin."
            requestHref={changeRequest("Location change request", `I'd like to change my location from ${creatorProfile.location} to: `)}
          />
        ) : (
          <div className="field">
            <label htmlFor="location">State / City</label>
            <LocationSelect name="location" id="creator-location" defaultCountry={country} />
            <div className="hint">You can add this once. After you save it, only the admin can change it.</div>
          </div>
        )}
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
        <div className="field">
          <label>Top Audience Cities</label>
          <LocationChips name="top_cities" id="top-cities" initial={creatorProfile?.top_cities ?? []} max={5} defaultCountry={country} addLabel="Add city" />
          <div className="hint">Pick the cities where most of your audience lives — up to 5.</div>
        </div>
        <AudienceFields femalePct={creatorProfile?.gender_female_pct ?? null} ageBands={creatorProfile?.age_bands ?? null} />
      </div>

      <button className="btn btn-gold mt-16" type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save Profile"}
      </button>
    </form>
  );
}
