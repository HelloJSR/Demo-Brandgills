"use client";

import { useActionState, useState } from "react";
import { updateBrandProfile, type ActionState } from "./actions";
import { FieldCount, FormSectionTitle, ProfileHeaderPhotos, TipChips } from "@/components/ui/ProfileFormParts";
import type { BrandProfile, Profile } from "@brandgills/shared";
import { AiTextarea } from "@/components/ai/AiTextarea";
import { RichTextEditor } from "@/components/ui/RichTextEditor";
import { LocationSelect } from "@/components/ui/LocationSelect";
import { BRAND_ABOUT_TEMPLATES } from "@/lib/editor-templates";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

const BRAND_TIPS = [
  { label: "Says what you sell", test: /\b(sell|make|offer|brand|products?|services?|platform|collection|range|app|store)/i },
  { label: "Names your audience", test: /\b(audience|customers?|women|men|kids|teens?|youth|gen\s?z|millennials?|families|professionals?|students?)/i },
  { label: "Describes campaign style", test: /\b(campaigns?|creators?|reels?|content|collaborations?|influencers?|ugc|authentic|storytelling)/i },
  { label: "Says why creators should work with you", test: /\b(pay|payment|on[- ]time|support|long[- ]term|repeat|freedom|brief|partnership|growing|trusted|award)/i },
];

const BRAND_INDUSTRIES = ["Beauty & Personal Care", "Apparel", "F&B", "Electronics", "FinTech"];
const SOCIAL_FIELDS = [
  { key: "instagram", label: "Instagram" },
  { key: "facebook", label: "Facebook" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "twitter", label: "X (Twitter)" },
  { key: "youtube", label: "YouTube" },
  { key: "tiktok", label: "TikTok" },
] as const;
const HIGHLIGHT_ICONS = ["shield", "star", "checkCircle", "target", "flag", "sun"] as const;

/** `org`: "Agency" on an agency's own profile (Agency Portal), otherwise "Brand". */
export function BrandProfileForm({ profile, brandProfile, org = "Brand" }: { profile: Profile; brandProfile: BrandProfile | null; org?: "Agency" | "Brand" }) {
  const orgLower = org.toLowerCase();
  const [tagline, setTagline] = useState(brandProfile?.tagline ?? "");
  const [description, setDescription] = useState(brandProfile?.description ?? "");
  const [state, formAction, pending] = useActionState<ActionState, FormData>(updateBrandProfile, undefined);
  const social = brandProfile?.social_links ?? {};
  const highlights = brandProfile?.highlights ?? [];

  return (
    <form action={formAction}>
      {state?.error && <div className="auth-error">{state.error}</div>}
      {state?.success && (
        <div className="badge badge-success mb-16" style={{ display: "flex" }}>
          {state.success}
        </div>
      )}

      <div className="form-section" id="brand-identity">
        <FormSectionTitle icon="image" kicker={`${org} Identity`} title={"Logo & cover banner"} />
        <ProfileHeaderPhotos
          coverName="cover_photo"
          photoName="logo_photo"
          removeCoverName="remove_cover"
          removePhotoName="remove_logo"
          coverUrl={brandProfile?.cover_url}
          photoUrl={brandProfile?.logo_url}
          displayName={profile.business_name || profile.full_name || ""}
          subtitle={brandProfile?.tagline ?? undefined}
          photoLabel="Logo"
          round={false}
        />
      </div>

      <div className="form-section" id="company-details">
        <FormSectionTitle icon="building" kicker={"Company Details"} title={`What creators see when they view your ${orgLower}`} />
        <div className="field">
          <label htmlFor="business_name">Business / {org} Name</label>
          <input id="business_name" name="business_name" type="text" defaultValue={profile.business_name ?? ""} placeholder="Your company name" />
        </div>
        <div className="field">
          <label className="fl" htmlFor="tagline">
            Tagline <FieldCount value={tagline} max={80} />
          </label>
          <input id="tagline" name="tagline" type="text" value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder={`One line about your ${orgLower}`} />
          <FieldSuggest kind="brand_tagline" starters />
          <div className="hint">Shown under your {orgLower} name.</div>
        </div>
        <div className="field is-bio">
          <label className="fl" htmlFor="description">
            Description <FieldCount value={description} max={800} aim={300} />
          </label>
          <RichTextEditor
            id="description" suggest="brand_about"
            name="description"
            rows={6}
            maxLength={800}
            value={description}
            onValueChange={setDescription}
            templates={BRAND_ABOUT_TEMPLATES}
            placeholder="Tell creators about your company, products and campaign style"
          />
          <TipChips text={description} checks={BRAND_TIPS} />
        </div>
        <div className="field">
          <label htmlFor="attributes">{org} Attributes</label>
          <input
            id="attributes"
            name="attributes"
            type="text"
            defaultValue={(brandProfile?.attributes ?? []).join(", ")}
            placeholder="Clean Beauty, Cruelty Free, Skin First"
          />
          <div className="hint">Comma-separated — shown as chips under your company story.</div>
        </div>
        <div className="input-row">
          <div className="field">
            <label htmlFor="category">Industry</label>
            <select id="category" name="category" defaultValue={profile.category ?? ""}>
              <option value="" disabled>
                Select an industry
              </option>
              {BRAND_INDUSTRIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="headquarters">Headquarters</label>
            <LocationSelect name="headquarters" id="headquarters" defaultValue={brandProfile?.headquarters ?? ""} defaultCountry={profile.country} />
          </div>
          <div className="field">
            <label htmlFor="website">Website</label>
            <input id="website" name="website" type="url" defaultValue={brandProfile?.website ?? ""} placeholder="https://yourbrand.com" />
          </div>
        </div>
      </div>

      <div className="form-section" id="contact-details">
        <FormSectionTitle icon="mail" kicker={"Contact Details"} title={"How the BrandGills team can reach you"} />
        <div className="field">
          <label htmlFor="mobile">Contact Phone</label>
          <input id="mobile" name="mobile" type="tel" defaultValue={profile.mobile ?? ""} placeholder="+971 50 123 4567" />
          <div className="hint">Private: only you and the BrandGills team see this number. Creators never see it.</div>
        </div>
      </div>

      <div className="form-section" id="social-links">
        <FormSectionTitle icon="link" kicker={"Social Links"} title={`Connect your ${orgLower}'s channels`} />
        <div className="input-row" style={{ flexWrap: "wrap" }}>
          {SOCIAL_FIELDS.map(({ key, label }) => (
            <div className="field" key={key} style={{ flex: "1 1 220px" }}>
              <label htmlFor={`social_${key}`}>{label}</label>
              <input
                id={`social_${key}`}
                name={`social_${key}`}
                type="url"
                defaultValue={social[key] ?? ""}
                placeholder={`https://${key}.com/yourbrand`}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="form-section" id="brand-guidelines">
        <FormSectionTitle icon="star" kicker={`${org} Highlights`} title={"Up to 4 short highlight cards shown on your About tab"} />
        {[1, 2, 3, 4].map((i) => {
          const h = highlights[i - 1];
          return (
            <div className="input-row" key={i}>
              <div className="field" style={{ maxWidth: 140 }}>
                <label htmlFor={`highlight_icon_${i}`}>Icon</label>
                <select id={`highlight_icon_${i}`} name={`highlight_icon_${i}`} defaultValue={h?.icon ?? "star"}>
                  {HIGHLIGHT_ICONS.map((icon) => (
                    <option key={icon} value={icon}>
                      {icon}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor={`highlight_title_${i}`}>Title {i}</label>
                <input id={`highlight_title_${i}`} name={`highlight_title_${i}`} type="text" defaultValue={h?.title ?? ""} placeholder="Cruelty Free" />
              </div>
              <div className="field">
                <label htmlFor={`highlight_sub_${i}`}>Subtitle {i}</label>
                <input id={`highlight_sub_${i}`} name={`highlight_sub_${i}`} type="text" defaultValue={h?.sub ?? ""} placeholder="No animal testing" />
              </div>
            </div>
          );
        })}

        <FormSectionTitle className="mt-16" icon="shield" kicker={`${org} Guidelines`} title="Voice, tone and visual identity notes" />
        <div className="field">
          <label htmlFor="brand_voice">{org} Voice</label>
          <input id="brand_voice" name="brand_voice" type="text" defaultValue={brandProfile?.brand_voice ?? ""} placeholder="Warm, confident, inclusive" />
        </div>
        <div className="input-row">
          <div className="field">
            <label htmlFor="brand_dos">Do&apos;s</label>
            <AiTextarea id="brand_dos" name="brand_dos" defaultValue={brandProfile?.brand_dos ?? ""} placeholder="Use natural lighting, tag @luxeva.cosmetics" />
          </div>
          <div className="field">
            <label htmlFor="brand_donts">Don&apos;ts</label>
            <AiTextarea id="brand_donts" name="brand_donts" defaultValue={brandProfile?.brand_donts ?? ""} placeholder="No competitor products in frame" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="brand_colors">{org} Colors</label>
          <input id="brand_colors" name="brand_colors" type="text" defaultValue={brandProfile?.brand_colors ?? ""} placeholder="#C9A227, #1C1C1F, #F5F1E8" />
          <div className="hint">Comma-separated hex codes.</div>
        </div>
      </div>

      <button className="btn btn-gold mt-16" type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save Profile"}
      </button>
    </form>
  );
}
