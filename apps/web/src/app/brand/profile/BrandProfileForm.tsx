"use client";

import { useActionState } from "react";
import { updateBrandProfile, type ActionState } from "./actions";
import { PhotoField } from "@/components/ui/PhotoField";
import type { BrandProfile, Profile } from "@brandgills/shared";
import { AiTextarea } from "@/components/ai/AiTextarea";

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

export function BrandProfileForm({ profile, brandProfile }: { profile: Profile; brandProfile: BrandProfile | null }) {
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
        <div className="form-section-title">
          <span className="section-kicker">Brand Identity</span>
          <h4>Logo &amp; cover banner</h4>
        </div>
        <div className="photo-upload-grid">
          <PhotoField
            label="Logo"
            hint="Square logo, up to 5MB."
            name="logo_photo"
            removeName="remove_logo"
            currentUrl={brandProfile?.logo_url}
            previewClassName="avatar-preview"
          />
          <PhotoField
            label="Cover Photo"
            hint="Wide banner shown behind your header, up to 5MB."
            name="cover_photo"
            removeName="remove_cover"
            currentUrl={brandProfile?.cover_url}
            previewClassName="cover-preview"
          />
        </div>
      </div>

      <div className="form-section" id="company-details">
        <div className="form-section-title">
          <span className="section-kicker">Company Details</span>
          <h4>What creators see when they view your brand</h4>
        </div>
        <div className="field">
          <label htmlFor="business_name">Business / Brand Name</label>
          <input id="business_name" name="business_name" type="text" defaultValue={profile.business_name ?? ""} placeholder="Your company name" />
        </div>
        <div className="field">
          <label htmlFor="tagline">Tagline</label>
          <input id="tagline" name="tagline" type="text" defaultValue={brandProfile?.tagline ?? ""} placeholder="One line about your brand" />
        </div>
        <div className="field">
          <label htmlFor="description">Description</label>
          <AiTextarea
            id="description"
            name="description"
            defaultValue={brandProfile?.description ?? ""}
            placeholder="Tell creators about your company, products and campaign style"
          />
        </div>
        <div className="field">
          <label htmlFor="attributes">Brand Attributes</label>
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
            <input id="headquarters" name="headquarters" type="text" defaultValue={brandProfile?.headquarters ?? ""} placeholder="Gurugram, Haryana, India" />
          </div>
          <div className="field">
            <label htmlFor="website">Website</label>
            <input id="website" name="website" type="url" defaultValue={brandProfile?.website ?? ""} placeholder="https://yourbrand.com" />
          </div>
        </div>
      </div>

      <div className="form-section" id="contact-details">
        <div className="form-section-title">
          <span className="section-kicker">Contact Details</span>
          <h4>How creators &amp; support can reach you</h4>
        </div>
        <div className="field">
          <label htmlFor="mobile">Contact Phone</label>
          <input id="mobile" name="mobile" type="tel" defaultValue={profile.mobile ?? ""} placeholder="+91 98765 43210" />
        </div>
      </div>

      <div className="form-section" id="social-links">
        <div className="form-section-title">
          <span className="section-kicker">Social Links</span>
          <h4>Connect your brand&apos;s channels</h4>
        </div>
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
        <div className="form-section-title">
          <span className="section-kicker">Brand Highlights</span>
          <h4>Up to 4 short highlight cards shown on your About tab</h4>
        </div>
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

        <div className="form-section-title mt-16">
          <span className="section-kicker">Brand Guidelines</span>
          <h4>Voice, tone and visual identity notes</h4>
        </div>
        <div className="field">
          <label htmlFor="brand_voice">Brand Voice</label>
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
          <label htmlFor="brand_colors">Brand Colors</label>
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
