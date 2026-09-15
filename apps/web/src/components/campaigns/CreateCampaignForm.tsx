"use client";

import { useActionState, useState } from "react";
import { createCampaign, type ActionState } from "@/lib/actions/campaigns";
import { Icon, type IconName } from "@/components/icons/Icon";
import { DatePicker } from "@/components/ui/DatePicker";
import { PhotoField } from "@/components/ui/PhotoField";
import {
  CAMPAIGN_TYPE_META,
  CAMPAIGN_TYPES,
  CAMPAIGN_CATEGORIES,
  CAMPAIGN_PLATFORMS,
  CAMPAIGN_CONTENT_FORMATS,
  CONTENT_FORMAT_FIELDS,
  PLATFORM_CONTENT_FORMATS,
  FOLLOWER_TIERS,
  EXECUTION_MODES,
  type CampaignBriefType,
} from "@brandgills/shared";

export function CreateCampaignForm({ currencySymbol }: { currencySymbol: string }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(createCampaign, undefined);
  const [campaignType, setCampaignType] = useState<CampaignBriefType>("paid");
  const [budget, setBudget] = useState("");
  const [slots, setSlots] = useState("1");
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>([]);
  const [selectedFormats, setSelectedFormats] = useState<string[]>([]);
  const [executionMode, setExecutionMode] = useState("");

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

  return (
    <form action={formAction} className="card">
      {state?.error && <div className="auth-error">{state.error}</div>}

      <div className="field">
        <label>
          Campaign Type <span className="req">*</span>
        </label>
        <div className="radio-card-group">
          {CAMPAIGN_TYPES.map((t) => (
            <label className="radio-card" key={t}>
              <input
                type="radio"
                name="campaign_type"
                value={t}
                checked={campaignType === t}
                onChange={() => setCampaignType(t)}
              />
              <div className="rc-title">{CAMPAIGN_TYPE_META[t].label}</div>
              <div className="rc-sub">{CAMPAIGN_TYPE_META[t].sub}</div>
            </label>
          ))}
        </div>
      </div>

      <div className="field">
        <PhotoField
          label="Campaign Cover / Product Photo"
          hint="Shown on the brief card creators see — product shot or campaign banner, up to 5MB."
          name="cover_photo"
          previewClassName="cover-preview"
        />
      </div>

      <div className="input-row">
        <div className="field">
          <label htmlFor="title">
            Campaign Title <span className="req">*</span>
          </label>
          <input id="title" name="title" type="text" placeholder="e.g. Autumn Staycation &amp; Culinary Showcase" required />
        </div>
        <div className="field">
          <label htmlFor="category">
            Category / Niche <span className="req">*</span>
          </label>
          <select id="category" name="category" defaultValue="" required>
            <option value="" disabled>
              Select a category
            </option>
            {CAMPAIGN_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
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
            {campaignType === "paid" ? "Locked in escrow from your wallet balance when you post this brief." : "Estimated value of the barter offer."}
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

      <div className="field">
        <label>
          Platform Requirements (Select All Applicable) <span className="req">*</span>
        </label>
        <div className="chip-select">
          {CAMPAIGN_PLATFORMS.map((p) => (
            <label className="chip-opt" key={p}>
              <input
                type="checkbox"
                name="platforms"
                value={p}
                checked={selectedPlatforms.includes(p)}
                onChange={() => togglePlatform(p)}
              />
              {p}
            </label>
          ))}
        </div>
      </div>

      <div className="input-row">
        <div className="field">
          <label htmlFor="location">
            Campaign Location <span className="req">*</span>
          </label>
          <input id="location" name="location" type="text" placeholder="e.g. Mumbai, India" required />
        </div>
        <div className="field">
          <label htmlFor="follower_tier">
            Follower Requirement <span className="req">*</span>
          </label>
          <select id="follower_tier" name="follower_tier" defaultValue="" required>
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
          <DatePicker id="start_date" name="start_date" required />
        </div>
        <div className="field">
          <label htmlFor="application_deadline">
            Deadline <span className="req">*</span>
          </label>
          <DatePicker id="application_deadline" name="application_deadline" required />
        </div>
      </div>

      <div className="field">
        <label>
          Required Content Formats <span className="req">*</span>
        </label>
        {selectedPlatforms.length === 0 && (
          <div className="hint mb-8">Pick a platform above to narrow this down to its formats.</div>
        )}
        <div className="chip-select">
          {availableFormats.map((f) => (
            <label className="chip-opt" key={f}>
              <input
                type="checkbox"
                name="content_formats"
                value={f}
                checked={selectedFormats.includes(f)}
                onChange={() => toggleFormat(f)}
              />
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

      <div className="field">
        <label htmlFor="description">Campaign Brief / Description</label>
        <textarea id="description" name="description" placeholder="What are you looking for from creators?" rows={4} />
      </div>

      <button className="btn btn-gold btn-block" type="submit" disabled={pending}>
        {pending ? "Posting…" : "Post Campaign Brief"}
      </button>
    </form>
  );
}
