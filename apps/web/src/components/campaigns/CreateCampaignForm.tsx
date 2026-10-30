"use client";

import { OtherDetailField } from "@/components/ui/OtherDetailField";
import { Fragment, useActionState, useRef, useState, type ChangeEvent } from "react";
import { createCampaign, type ActionState } from "@/lib/actions/campaigns";
import { Icon, type IconName } from "@/components/icons/Icon";
import { DatePicker } from "@/components/ui/DatePicker";
import { PhotoField } from "@/components/ui/PhotoField";
import { CAMPAIGN_BANNER_LABEL, bannerSizeError } from "@/lib/campaign-banner";
import { InviteCreatorsPicker } from "@/components/campaigns/InviteCreatorsPicker";
import { MultiSelectDropdown } from "@/components/ui/MultiSelectDropdown";
import { LocationChips, LocationSelect } from "@/components/ui/LocationSelect";
import { Modal } from "@/components/ui/Modal";
import { CampaignBriefCard } from "@/components/campaigns/CampaignBriefCard";
import { fmtDate, truncateWords, fmtDateRange } from "@/lib/format";
import type { DiscoveryCreator } from "@/lib/discovery-types";
import {
  CAMPAIGN_TYPE_META,
  CAMPAIGN_TYPES,
  CAMPAIGN_CATEGORIES,
  CAMPAIGN_PLATFORMS,
  CAMPAIGN_CONTENT_FORMATS,
  CONTENT_FORMAT_FIELDS,
  PLATFORM_CONTENT_FORMATS,
  FOLLOWER_TIERS,
  CAMPAIGN_LANGUAGES,
  EXECUTION_MODES,
  CAMPAIGN_VISIBILITY_META,
  CAMPAIGN_DESCRIPTION_MIN_WORDS,
  CAMPAIGN_DESCRIPTION_MAX_WORDS,
  type CampaignBriefType,
} from "@brandgills/shared";
import { RichTextEditor } from "@/components/ui/RichTextEditor";
import { RichText } from "@/components/ui/RichText";
import { CAMPAIGN_BRIEF_TEMPLATES } from "@/lib/editor-templates";
import { countWordsOf, plainText } from "@/lib/markdown-lite";

const CAMPAIGN_VISIBILITIES = ["public", "invite_only", "private"] as const;
type CampaignVisibility = (typeof CAMPAIGN_VISIBILITIES)[number];
const AGE_BAND_LABELS = ["18-24", "25-34", "35-44", "45+"];
const PREVIEW_DESCRIPTION_MAX_WORDS = 22;

const CAMPAIGN_TYPE_ICONS: Record<CampaignBriefType, IconName> = {
  paid: "wallet",
  barter: "collab",
  product_review: "star",
  brand_awareness: "marketing",
  event_coverage: "calendar",
  product_launch: "rocket",
  affiliate: "link",
  giveaway: "loyalty",
  ugc: "users",
  custom: "settings",
};

const STEPS = [
  { key: "basics", label: "Basics", sub: "Campaign details", intro: "Campaign type, budget, platforms, formats and timeline." },
  { key: "eligibility", label: "Creator Eligibility", sub: "Set requirements", intro: "Optional filters to narrow down which creators this brief is meant for." },
  { key: "creators", label: "Creators", sub: "Who can see this", intro: "Choose who can see this brief — everyone, or a hand-picked list you invite." },
  { key: "review", label: "Review & Publish", sub: "Check and launch", intro: "Double-check everything below before it goes live." },
] as const;

interface PreviewFields {
  title: string;
  category: string;
  location: string;
  followerTier: string;
  startDate: string;
  deadline: string;
  description: string;
  languages: string;
  minEngagement: string;
  minFollowers: string;
  maxFollowers: string;
  audienceMinFemale: string;
  audienceLocations: string;
}
const EMPTY_PREVIEW: PreviewFields = {
  title: "",
  category: "",
  location: "",
  followerTier: "",
  startDate: "",
  deadline: "",
  description: "",
  languages: "",
  minEngagement: "",
  minFollowers: "",
  maxFollowers: "",
  audienceMinFemale: "",
  audienceLocations: "",
};

/** Values copied from an existing campaign ("Duplicate") — dates are left for the brand to pick. */
export interface CampaignPrefill {
  title: string;
  description: string;
  category: string;
  location: string;
  followerTier: string;
  campaignType: CampaignBriefType;
  visibility: CampaignVisibility;
  budget: string;
  slots: string;
  platforms: string[];
  formats: string[];
  executionMode: string;
  coverUrl: string | null;
  languages: string[];
  minEngagement: string;
  minFollowers: string;
  maxFollowers: string;
  audienceMinFemale: string;
  audienceAgeBands: string[];
  audienceLocations: string[];
}

export function CreateCampaignForm({
  prefill,
  currencySymbol,
  creators,
  availableCredits,
  unlockCost,
  brandName,
  brandWebsite,
  brandLogoUrl,
  brandCountry,
  brandFeePct = 0,
}: {
  /** Admin's brand fee %, secured together with a paid campaign's budget. */
  brandFeePct?: number;
  /** ISO code the location dropdowns start from (the brand's own country). */
  brandCountry?: string | null;
  prefill?: CampaignPrefill | null;
  currencySymbol: string;
  creators: DiscoveryCreator[];
  availableCredits: number;
  unlockCost: number;
  brandName: string;
  brandWebsite: string | null;
  brandLogoUrl?: string | null;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(createCampaign, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState(0);

  const [campaignType, setCampaignType] = useState<CampaignBriefType>(prefill?.campaignType ?? "paid");
  // "Other" niche → the brand names it; a duplicated campaign with an unlisted niche reopens as Other + that text.
  const prefillListed = !prefill?.category || (CAMPAIGN_CATEGORIES as readonly string[]).includes(prefill.category);
  const [categoryChoice, setCategoryChoice] = useState(prefill?.category ? (prefillListed ? prefill.category : "Other") : "");
  const [categoryOther, setCategoryOther] = useState(prefillListed ? "" : (prefill?.category ?? ""));
  const [visibility, setVisibility] = useState<CampaignVisibility>(prefill?.visibility ?? "public");
  const [budget, setBudget] = useState(prefill?.budget ?? "");
  const [slots, setSlots] = useState(prefill?.slots ?? "1");
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(prefill?.platforms ?? []);
  const [selectedFormats, setSelectedFormats] = useState<string[]>(prefill?.formats ?? []);
  const [executionMode, setExecutionMode] = useState(prefill?.executionMode ?? "");
  const [audienceAgeBands, setAudienceAgeBands] = useState<string[]>(prefill?.audienceAgeBands ?? []);
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>(prefill?.languages ?? []);
  const [selectedAudienceLocations, setSelectedAudienceLocations] = useState<string[]>(prefill?.audienceLocations ?? []);
  const [remoteAnywhere, setRemoteAnywhere] = useState<boolean>(/^(remote|online|anywhere|worldwide|global)$/i.test((prefill?.location ?? "").trim()));
  const [selectedCreatorIds, setSelectedCreatorIds] = useState<string[]>([]);
  const [preview, setPreview] = useState<PreviewFields>(() =>
    prefill
      ? {
          ...EMPTY_PREVIEW,
          title: prefill.title,
          category: prefill.category,
          location: prefill.location,
          followerTier: prefill.followerTier,
          description: prefill.description,
          languages: prefill.languages.join(", "),
          minEngagement: prefill.minEngagement,
          minFollowers: prefill.minFollowers,
          maxFollowers: prefill.maxFollowers,
          audienceMinFemale: prefill.audienceMinFemale,
          audienceLocations: prefill.audienceLocations.join(", "),
        }
      : EMPTY_PREVIEW,
  );
  const [coverUrl, setCoverUrl] = useState<string | null>(prefill?.coverUrl ?? null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  function updatePreview<K extends keyof PreviewFields>(key: K) {
    return (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setPreview((p) => ({ ...p, [key]: e.target.value }));
  }

  const descriptionWordCount = countWordsOf(preview.description);
  const descriptionTooShort = descriptionWordCount > 0 && descriptionWordCount < CAMPAIGN_DESCRIPTION_MIN_WORDS;
  const descriptionTooLong = descriptionWordCount > CAMPAIGN_DESCRIPTION_MAX_WORDS;

  const perCreator = (() => {
    const b = Number(budget);
    const s = Math.max(1, Math.round(Number(slots) || 1));
    if (!b || b <= 0) return null;
    return Math.round(b / s);
  })();

  // Union of the formats relevant to whichever platforms are checked — e.g.
  // checking Instagram + YouTube shows Reel/Photo Post/Story/Carousel plus
  // Shorts/Full Video. Nothing checked yet -> show every format so the field
  // isn't empty before a platform is picked.
  const availableFormats =
    selectedPlatforms.length === 0
      ? CAMPAIGN_CONTENT_FORMATS
      : CAMPAIGN_CONTENT_FORMATS.filter((f) => selectedPlatforms.some((p) => PLATFORM_CONTENT_FORMATS[p as keyof typeof PLATFORM_CONTENT_FORMATS]?.includes(f)));

  function togglePlatform(platform: string) {
    setSelectedPlatforms((prev) => {
      const next = prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform];
      const stillAvailable =
        next.length === 0
          ? CAMPAIGN_CONTENT_FORMATS
          : CAMPAIGN_CONTENT_FORMATS.filter((f) => next.some((p) => PLATFORM_CONTENT_FORMATS[p as keyof typeof PLATFORM_CONTENT_FORMATS]?.includes(f)));
      setSelectedFormats((formats) => formats.filter((f) => (stillAvailable as readonly string[]).includes(f)));
      return next;
    });
  }

  function toggleFormat(format: string) {
    setSelectedFormats((prev) => (prev.includes(format) ? prev.filter((f) => f !== format) : [...prev, format]));
  }

  function toggleAgeBand(label: string) {
    setAudienceAgeBands((prev) => (prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]));
  }

  function updateLanguages(next: string[]) {
    setSelectedLanguages(next);
    setPreview((p) => ({ ...p, languages: next.join(", ") }));
  }

  function updateAudienceLocations(next: string[]) {
    setSelectedAudienceLocations(next);
    setPreview((p) => ({ ...p, audienceLocations: next.join(", ") }));
  }

  // Hidden (non-rendered) required fields are excluded from the native
  // Constraint Validation API, so checkValidity() here only ever looks at
  // whichever step is currently visible — no custom per-step validation
  // logic needed.
  function goNext() {
    const form = formRef.current;
    if (form && !form.checkValidity()) {
      form.reportValidity();
      return;
    }
    // Word count can't be enforced with minLength/maxLength (those count
    // characters), so it's gated here instead — the counter below the
    // textarea already turns red and explains why.
    if (step === 0 && (descriptionTooShort || descriptionTooLong)) {
      return;
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }
  function goBack() {
    setStep((s) => Math.max(s - 1, 0));
  }
  function goToStep(i: number) {
    if (i <= step) setStep(i);
  }

  const selectedCreators = creators.filter((c) => selectedCreatorIds.includes(c.id));
  const hasEligibilityFilters =
    !!preview.languages ||
    !!preview.minEngagement ||
    !!preview.minFollowers ||
    !!preview.maxFollowers ||
    !!preview.audienceMinFemale ||
    audienceAgeBands.length > 0 ||
    !!preview.audienceLocations;

  return (
    <form action={formAction} className="card" ref={formRef}>
      {state?.error && <div className="auth-error">{state.error}</div>}

      <div className="cc-layout">
      <div className="cc-form-col">
      <div className="cc-stepper">
        {STEPS.map((s, i) => (
          <Fragment key={s.key}>
            <button
              type="button"
              className={`cc-stepper-item${i === step ? " active" : ""}${i < step ? " done" : ""}`}
              onClick={() => goToStep(i)}
              disabled={i > step}
            >
              <span className="cc-stepper-circle">{i < step ? <Icon name="check" size={13} /> : i + 1}</span>
              <span className="cc-stepper-text">
                <span className="cc-stepper-label">{s.label}</span>
                <span className="cc-stepper-sub">{s.sub}</span>
              </span>
            </button>
            {i < STEPS.length - 1 && <span className={`cc-stepper-connector${i < step ? " done" : ""}`} />}
          </Fragment>
        ))}
      </div>

      <div className="cc-step-intro">
        <span className="section-kicker">
          Step {step + 1} of {STEPS.length} · {STEPS[step].label}
        </span>
        <p>{STEPS[step].intro}</p>
      </div>

      {/* STEP 1: BASICS */}
      <div hidden={step !== 0}>
        <div className="field">
          <label>
            Campaign Type <span className="req">*</span>
          </label>
          <div className="radio-card-group">
            {CAMPAIGN_TYPES.map((t) => (
              <label className="radio-card" key={t}>
                <input type="radio" name="campaign_type" value={t} checked={campaignType === t} onChange={() => setCampaignType(t)} />
                <span className="rc-check">
                  <Icon name="check" size={11} />
                </span>
                <div className="rc-row">
                  <div className="rc-icon">
                    <Icon name={CAMPAIGN_TYPE_ICONS[t]} size={17} />
                  </div>
                  <div>
                    <div className="rc-title">{CAMPAIGN_TYPE_META[t].label}</div>
                    <div className="rc-sub">{CAMPAIGN_TYPE_META[t].sub}</div>
                  </div>
                </div>
              </label>
            ))}
          </div>
          <OtherDetailField
            show={campaignType === "custom"}
            name="custom_type_details"
            label="Describe your custom campaign"
            placeholder="What kind of collaboration is this, and what are the terms?"
            rows={3}
            maxLength={300}
            defaultValue={""}
            hint="Creators see this at the top of your brief."
          />
        </div>

        <div className="form-section">
          <div className="form-section-title">
            <span className="section-kicker">
              <Icon name="edit" size={11} /> Campaign Basics
            </span>
            <h4>Add the key details about your campaign</h4>
          </div>
          <div className="field">
            <PhotoField
              label="Campaign Cover / Product Photo"
              hint={`Banner must be exactly ${CAMPAIGN_BANNER_LABEL} (2:1) — PNG, JPG or WebP, up to 5MB. Shown whole on the brief cards creators see.`}
              validateSize={bannerSizeError}
              name="cover_photo"
              currentUrl={prefill?.coverUrl ?? null}
              removeName={prefill?.coverUrl ? "remove_cover" : undefined}
              previewClassName="cover-preview"
              onPreviewChange={setCoverUrl}
            />
            {prefill?.coverUrl && <input type="hidden" name="existing_cover_url" value={prefill.coverUrl} />}
          </div>
          <div className="input-row">
            <div className="field">
              <label htmlFor="title">
                Campaign Title <span className="req">*</span>
              </label>
              <input id="title" name="title" type="text" placeholder="e.g. Autumn Staycation &amp; Culinary Showcase" defaultValue={prefill?.title} onChange={updatePreview("title")} required />
            </div>
            <div className="field">
              <label htmlFor="description">
                Campaign Brief / Description <span className="req">*</span>
              </label>
              <RichTextEditor
                id="description"
                name="description"
                placeholder="What are you looking for from creators? Pick a template to start fast."
                rows={6}
                required
                defaultValue={prefill?.description}
                minWords={CAMPAIGN_DESCRIPTION_MIN_WORDS}
                maxWords={CAMPAIGN_DESCRIPTION_MAX_WORDS}
                templates={CAMPAIGN_BRIEF_TEMPLATES}
                onValueChange={(v) => setPreview((p) => ({ ...p, description: v }))}
              />
            </div>
          </div>
          <div className="input-row">
            <div className="field">
              <label htmlFor="category">
                Category / Niche <span className="req">*</span>
              </label>
              <select
                id="category"
                name="category"
                value={categoryChoice}
                onChange={(e) => {
                  setCategoryChoice(e.target.value);
                  setPreview((p) => ({ ...p, category: e.target.value === "Other" ? categoryOther.trim() || "Other" : e.target.value }));
                }}
                required
              >
                <option value="" disabled>
                  Select a category
                </option>
                {CAMPAIGN_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <OtherDetailField
                show={categoryChoice === "Other"}
                name="category_other"
                label="Specify your category"
                placeholder="e.g. Pet Care, Photography, Wedding Planning"
                value={categoryOther}
                onChange={(e) => {
                  setCategoryOther(e.target.value);
                  setPreview((p) => ({ ...p, category: e.target.value.trim() || "Other" }));
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="location">
                Campaign Location <span className="req">*</span>
              </label>
              {remoteAnywhere ? (
                <input type="hidden" name="location" value="Remote" />
              ) : (
                <LocationSelect
                  name="location"
                  id="campaign-location"
                  defaultValue={prefill?.location}
                  defaultCountry={brandCountry}
                  required
                  requireCity
                  onChange={(v) => setPreview((p) => ({ ...p, location: v }))}
                />
              )}
              <label className="loc-remote">
                <input
                  type="checkbox"
                  checked={remoteAnywhere}
                  onChange={(e) => {
                    setRemoteAnywhere(e.target.checked);
                    setPreview((p) => ({ ...p, location: e.target.checked ? "Remote" : "" }));
                  }}
                />
                Remote — open to creators anywhere
              </label>
            </div>
          </div>
        </div>

        <div className="form-section">
          <div className="form-section-title">
            <span className="section-kicker">
              <Icon name="wallet" size={11} /> Budget &amp; Timeline
            </span>
            <h4>Set your budget and campaign duration</h4>
          </div>
          <div className="input-row">
            <div className="field">
              <label htmlFor="budget">
                Total Campaign Budget ({currencySymbol.trim()}) <span className="req">*</span>
              </label>
              <input
                id="budget"
                name="budget"
                type="number"
                min="0"
                placeholder="15000"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                required
              />
              <div className="hint">
                {campaignType === "paid"
                  ? brandFeePct > 0
                    ? `Secured from your wallet when you post this brief, together with the ${brandFeePct}% platform fee${Number(budget) > 0 ? ` (${currencySymbol.trim()} ${(Math.round(Number(budget) * brandFeePct) / 100).toLocaleString()})` : ""}. The fee goes to BrandGills as each creator's work is completed.`
                    : "Secured from your wallet balance when you post this brief."
                  : "Estimated value of the barter offer."}
              </div>
            </div>
            <div className="field">
              <label htmlFor="creator_slots">
                Creator Slots Needed <span className="req">*</span>
              </label>
              <input
                id="creator_slots"
                name="creator_slots"
                type="number"
                min="1"
                placeholder="5"
                value={slots}
                onChange={(e) => setSlots(e.target.value)}
                required
              />
              <div className="hint">{perCreator ? `Estimated payout per creator: ${currencySymbol}${perCreator.toLocaleString()}` : "Split evenly across slots by default."}</div>
            </div>
          </div>
          <div className="input-row">
            <div className="field">
              <label htmlFor="follower_tier">
                Follower Requirement <span className="req">*</span>
              </label>
              <select id="follower_tier" name="follower_tier" defaultValue={prefill?.followerTier ?? ""} onChange={updatePreview("followerTier")} required>
                <option value="" disabled>
                  Select a tier
                </option>
                {FOLLOWER_TIERS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="start_date">
                Start Date <span className="req">*</span>
              </label>
              <DatePicker id="start_date" name="start_date" onChange={(v) => setPreview((p) => ({ ...p, startDate: v }))} required />
            </div>
            <div className="field">
              <label htmlFor="application_deadline">
                Deadline <span className="req">*</span>
              </label>
              <DatePicker id="application_deadline" name="application_deadline" onChange={(v) => setPreview((p) => ({ ...p, deadline: v }))} required />
            </div>
          </div>
        </div>

        <div className="form-section">
          <div className="form-section-title">
            <span className="section-kicker">
              <Icon name="social" size={11} /> Target Platforms
            </span>
            <h4>Select where you want creators to create content</h4>
          </div>
          <div className="field">
            <label>
              Platform Requirements (Select All Applicable) <span className="req">*</span>
            </label>
            <div className="platform-tile-group">
              {CAMPAIGN_PLATFORMS.map((p) => (
                <label className="platform-tile" key={p}>
                  <input type="checkbox" name="platforms" value={p} checked={selectedPlatforms.includes(p)} onChange={() => togglePlatform(p)} />
                  {p}
                  <span className="platform-tile-check">
                    <Icon name="check" size={10} />
                  </span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="form-section">
          <div className="form-section-title">
            <span className="section-kicker">
              <Icon name="campaigns" size={11} /> Content &amp; Delivery
            </span>
            <h4>What creators need to produce, and how</h4>
          </div>
          <div className="field">
            <label>
              Required Content Formats <span className="req">*</span>
            </label>
            {selectedPlatforms.length === 0 && <div className="hint mb-8">Pick a platform above to narrow this down to its formats.</div>}
            <div className="chip-select">
              {availableFormats.map((f) => (
                <label className="chip-opt" key={f}>
                  <input type="checkbox" name="content_formats" value={f} checked={selectedFormats.includes(f)} onChange={() => toggleFormat(f)} />
                  {f}
                </label>
              ))}
            </div>

            {selectedFormats.map((format) => (
              <div className="format-detail-block" key={format}>
                <div className="fdb-title">{format} Details</div>
                <div className="input-row">
                  {CONTENT_FORMAT_FIELDS[format as keyof typeof CONTENT_FORMAT_FIELDS].map((field) => (
                    <div className="field" key={field.key} style={{ marginBottom: 0 }}>
                      <label htmlFor={field.key}>
                        {field.label} <span className="req">*</span>
                      </label>
                      {field.type === "select" ? (
                        <select id={field.key} name={field.key} defaultValue={field.defaultValue} required>
                          {field.options!.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input id={field.key} name={field.key} type="number" min="1" defaultValue={field.defaultValue} required />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="field">
            <label>
              Execution / Delivery Mode <span className="req">*</span>
            </label>
            <div className="radio-card-group">
              {EXECUTION_MODES.map((m) => (
                <label className="radio-card" key={m.value}>
                  <input
                    type="radio"
                    name="execution_mode"
                    value={m.value}
                    checked={executionMode === m.value}
                    onChange={() => setExecutionMode(m.value)}
                    required
                  />
                  <div className="rc-row">
                    <div className="rc-icon">
                      <Icon name={m.icon as IconName} size={17} />
                    </div>
                    <div>
                      <div className="rc-title">{m.label}</div>
                      <div className="rc-sub">{m.sub}</div>
                    </div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {executionMode === "onsite" && (
            <div className="form-section">
              <div className="form-section-title">
                <span className="section-kicker">On-site Visit Details</span>
                <h4>Required since creators will visit in person</h4>
              </div>
              <div className="field">
                <label htmlFor="visit_location">
                  Visit Location / Venue <span className="req">*</span>
                </label>
                <input id="visit_location" name="visit_location" type="text" placeholder="Store address or Google Maps link" required />
              </div>
              <div className="input-row">
                <div className="field">
                  <label htmlFor="visit_date">
                    Visit Date <span className="req">*</span>
                  </label>
                  <DatePicker id="visit_date" name="visit_date" required />
                </div>
                <div className="field">
                  <label htmlFor="visit_time">
                    Visit Time <span className="req">*</span>
                  </label>
                  <input id="visit_time" name="visit_time" type="time" required />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* STEP 2: ELIGIBILITY */}
      <div hidden={step !== 1}>
        <div className="input-row">
          <div className="field">
            <label htmlFor="languages">Languages</label>
            <input type="hidden" name="languages" value={selectedLanguages.join(",")} />
            <MultiSelectDropdown
              id="languages"
              options={CAMPAIGN_LANGUAGES}
              selected={selectedLanguages}
              onChange={updateLanguages}
              placeholder="Search languages…"
            />
            <div className="hint">Search and select as many as apply.</div>
          </div>
          <div className="field">
            <label htmlFor="min_engagement">Minimum Engagement Rate (%)</label>
            <input id="min_engagement" name="min_engagement" type="number" min="0" max="100" step="0.1" placeholder="3" defaultValue={prefill?.minEngagement} onChange={updatePreview("minEngagement")} />
          </div>
        </div>
        <div className="input-row">
          <div className="field">
            <label htmlFor="min_followers">Follower Range — Min</label>
            <input id="min_followers" name="min_followers" type="number" min="0" placeholder="10000" defaultValue={prefill?.minFollowers} onChange={updatePreview("minFollowers")} />
            <div className="hint">Replaces the tier above with an exact number, if set.</div>
          </div>
          <div className="field">
            <label htmlFor="max_followers">Follower Range — Max</label>
            <input id="max_followers" name="max_followers" type="number" min="0" placeholder="250000" defaultValue={prefill?.maxFollowers} onChange={updatePreview("maxFollowers")} />
          </div>
        </div>
        <div className="input-row">
          <div className="field">
            <label htmlFor="audience_min_female_pct">Min. Female Audience (%)</label>
            <input
              id="audience_min_female_pct"
              name="audience_min_female_pct"
              type="number"
              min="0"
              max="100"
              placeholder="60"
              defaultValue={prefill?.audienceMinFemale}
              onChange={updatePreview("audienceMinFemale")}
            />
          </div>
          <div className="field">
            <label htmlFor="audience_locations">Audience Locations</label>
            <LocationChips name="audience_locations" id="audience-locations" initial={selectedAudienceLocations} defaultCountry={brandCountry} addLabel="Add location" onChange={updateAudienceLocations} />
            <div className="hint">Where the creator's audience should be. Pick a country, state or city and add it — as many as you need.</div>
          </div>
        </div>
        <div className="field">
          <label>Audience Age Bands</label>
          <div className="chip-select">
            {AGE_BAND_LABELS.map((label) => (
              <label className="chip-opt" key={label}>
                <input type="checkbox" name="audience_age_bands" value={label} checked={audienceAgeBands.includes(label)} onChange={() => toggleAgeBand(label)} />
                {label}
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* STEP 3: CREATORS */}
      <div hidden={step !== 2}>
        <div className="field">
          <label>
            Campaign Visibility <span className="req">*</span>
          </label>
          <div className="radio-card-group radio-card-group-visibility">
            {CAMPAIGN_VISIBILITIES.map((v) => {
              const meta = CAMPAIGN_VISIBILITY_META[v];
              return (
                <label className="radio-card radio-card-visibility" key={v}>
                  <input type="radio" name="visibility" value={v} checked={visibility === v} onChange={() => setVisibility(v)} />
                  {meta.badge && <span className="rc-badge">{meta.badge}</span>}
                  <span className="rc-check">
                    <Icon name="check" size={11} />
                  </span>
                  <div className="rc-row">
                    <div className="rc-icon">
                      <Icon name={meta.icon as IconName} size={18} />
                    </div>
                    <div>
                      <div className="rc-title">{meta.label}</div>
                    </div>
                  </div>
                  <div className="rc-sub">{meta.sub}</div>
                </label>
              );
            })}
          </div>
          {visibility === "invite_only" && (
            <InviteCreatorsPicker creators={creators} availableCredits={availableCredits} unlockCost={unlockCost} selected={selectedCreatorIds} onChange={setSelectedCreatorIds} />
          )}
        </div>
      </div>

      {/* STEP 4: REVIEW */}
      <div hidden={step !== 3}>
        <div className="cc-review-grid">
          <div className="card card-tight">
            <div className="cc-review-title">Campaign Basics</div>
            <div className="cc-review-list">
              <div>
                <span>Title</span>
                <b>{preview.title || "—"}</b>
              </div>
              <div>
                <span>Type</span>
                <b>{CAMPAIGN_TYPE_META[campaignType].label}</b>
              </div>
              <div>
                <span>Category</span>
                <b>{preview.category || "—"}</b>
              </div>
              <div>
                <span>Budget</span>
                <b>{budget ? `${currencySymbol.trim()} ${Number(budget).toLocaleString()}` : "—"}</b>
              </div>
              <div>
                <span>Creator Slots</span>
                <b>{slots || "—"}</b>
              </div>
              <div>
                <span>Payout / Creator</span>
                <b>{perCreator ? `${currencySymbol.trim()} ${perCreator.toLocaleString()}` : "—"}</b>
              </div>
              <div>
                <span>Platforms</span>
                <b>{selectedPlatforms.join(", ") || "—"}</b>
              </div>
              <div>
                <span>Content Formats</span>
                <b>{selectedFormats.join(", ") || "—"}</b>
              </div>
              <div>
                <span>Execution Mode</span>
                <b>{EXECUTION_MODES.find((m) => m.value === executionMode)?.label ?? "—"}</b>
              </div>
              <div>
                <span>Location</span>
                <b>{preview.location || "—"}</b>
              </div>
              <div>
                <span>Follower Requirement</span>
                <b>{FOLLOWER_TIERS.find((t) => t.value === preview.followerTier)?.label ?? "—"}</b>
              </div>
              <div>
                <span>Start Date</span>
                <b>{preview.startDate ? fmtDate(preview.startDate) : "—"}</b>
              </div>
              <div>
                <span>Application Deadline</span>
                <b>{preview.deadline ? fmtDate(preview.deadline) : "—"}</b>
              </div>
            </div>
          </div>

          <div className="card card-tight">
            <div className="cc-review-title">Eligibility Filters</div>
            {hasEligibilityFilters ? (
              <div className="cc-review-list">
                {preview.languages && (
                  <div>
                    <span>Languages</span>
                    <b>{preview.languages}</b>
                  </div>
                )}
                {preview.minEngagement && (
                  <div>
                    <span>Min. Engagement</span>
                    <b>{preview.minEngagement}%</b>
                  </div>
                )}
                {(preview.minFollowers || preview.maxFollowers) && (
                  <div>
                    <span>Follower Range</span>
                    <b>
                      {preview.minFollowers ? Number(preview.minFollowers).toLocaleString() : "0"} –{" "}
                      {preview.maxFollowers ? Number(preview.maxFollowers).toLocaleString() : "∞"}
                    </b>
                  </div>
                )}
                {preview.audienceMinFemale && (
                  <div>
                    <span>Min. Female Audience</span>
                    <b>{preview.audienceMinFemale}%</b>
                  </div>
                )}
                {audienceAgeBands.length > 0 && (
                  <div>
                    <span>Age Bands</span>
                    <b>{audienceAgeBands.join(", ")}</b>
                  </div>
                )}
                {preview.audienceLocations && (
                  <div>
                    <span>Audience Locations</span>
                    <b>{preview.audienceLocations}</b>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-sm text-muted">No extra filters set — open to all matching creators.</div>
            )}
          </div>

          <div className="card card-tight">
            <div className="cc-review-title">Visibility &amp; Creators</div>
            <div className="cc-review-list">
              <div>
                <span>Visibility</span>
                <b>{CAMPAIGN_VISIBILITY_META[visibility].label}</b>
              </div>
            </div>
            {visibility === "invite_only" &&
              (selectedCreators.length === 0 ? (
                <div className="text-sm text-muted mt-8">No creators selected yet — go back to the Creators step to invite some.</div>
              ) : (
                <div className="cc-review-creator-chips mt-8">
                  {selectedCreators.map((c) => (
                    <span className="badge badge-neutral" key={c.id}>
                      {c.full_name || "Creator"}
                    </span>
                  ))}
                </div>
              ))}
          </div>

          {preview.description && (
            <div className="card card-tight">
              <div className="cc-review-title">Description</div>
              <RichText text={preview.description} className="text-sm" />
            </div>
          )}
        </div>
      </div>

      <div className="cc-wizard-nav">
        {step > 0 && (
          <button type="button" className="btn btn-secondary" onClick={goBack}>
            <Icon name="chevronLeft" size={15} /> Back
          </button>
        )}
        <div style={{ flex: 1 }} />
        {step < STEPS.length - 1 ? (
          <button type="button" className="btn btn-gold" onClick={goNext}>
            Next <Icon name="chevronRight" size={15} />
          </button>
        ) : (
          <button type="button" className="btn btn-gold" onClick={() => setConfirmOpen(true)} disabled={pending}>
            {pending ? "Posting…" : "Post Campaign Brief"}
          </button>
        )}
      </div>
      </div>

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Publish this campaign?">
        <p className="text-sm text-muted mb-16">
          Once published, this brief goes live and{" "}
          {visibility === "public" ? "any matching creator can discover and apply to it" : visibility === "invite_only" ? "the creators you invited can see and respond to it" : "it stays saved as a draft, visible to no one yet"}
          . Double-check the review below before confirming.
        </p>
        <div className="cc-review-list mb-16">
          <div>
            <span>Budget</span>
            <b>{budget ? `${currencySymbol.trim()} ${Number(budget).toLocaleString()}` : "—"}</b>
          </div>
          <div>
            <span>Creator Slots</span>
            <b>{slots || "—"}</b>
          </div>
          <div>
            <span>Visibility</span>
            <b>{CAMPAIGN_VISIBILITY_META[visibility].label}</b>
          </div>
        </div>
        <div className="cc-confirm-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setConfirmOpen(false)}>
            Cancel, keep editing
          </button>
          <button
            type="button"
            className="btn btn-gold"
            disabled={pending}
            onClick={() => {
              setConfirmOpen(false);
              formRef.current?.requestSubmit();
            }}
          >
            {pending ? "Posting…" : "Yes, publish it"}
          </button>
        </div>
      </Modal>

      <div className="cc-preview-col">
      <div className="cc-live-preview">
        <div className="cc-live-preview-label">
          <Icon name="eye" size={13} /> Live Preview — this is what creators will see
        </div>
        <div className="cc-live-preview-card">
          <CampaignBriefCard
            coverUrl={coverUrl}
            editableCoverInputId="cover_photo"
            brandName={brandName}
            brandWebsite={brandWebsite}
            brandLogoUrl={brandLogoUrl}
            typeLabel={CAMPAIGN_TYPE_META[campaignType].label}
            visibilityLabel={visibility !== "public" ? CAMPAIGN_VISIBILITY_META[visibility].label : undefined}
            title={preview.title || "Your campaign title"}
            location={preview.location}
            description={preview.description ? truncateWords(plainText(preview.description), PREVIEW_DESCRIPTION_MAX_WORDS) : undefined}
            deliverablesLabel={selectedFormats.length ? selectedFormats.join(", ") : "—"}
            creatorRequirementLabel={FOLLOWER_TIERS.find((t) => t.value === preview.followerTier)?.label ?? "Any"}
            payoutLabel={perCreator ? `${currencySymbol.trim()} ${perCreator.toLocaleString()}` : "—"}
            timelineLabel={preview.startDate || preview.deadline ? fmtDateRange(preview.startDate, preview.deadline) : "—"}
            platforms={selectedPlatforms}
            eligibility={
              hasEligibilityFilters
                ? {
                    languages: preview.languages,
                    minEngagement: preview.minEngagement ? `${preview.minEngagement}%` : undefined,
                    audience:
                      [
                        preview.audienceMinFemale ? `${preview.audienceMinFemale}%+ female` : null,
                        audienceAgeBands.length ? audienceAgeBands.join("/") : null,
                        preview.audienceLocations || null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || undefined,
                  }
                : undefined
            }
            slotsLabel={`${slots || 1} of ${slots || 1} slots remaining`}
            statusLabel={visibility === "private" ? "draft" : "applications open"}
          />
        </div>
      </div>
      </div>
      </div>
    </form>
  );
}
