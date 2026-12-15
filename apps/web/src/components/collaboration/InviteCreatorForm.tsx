"use client";

import { useState, useActionState } from "react";
import { createCollaboration, type ActionState } from "@/lib/actions/collaboration";
import { DatePicker } from "@/components/ui/DatePicker";
import { CAMPAIGN_PLATFORMS, CAMPAIGN_CONTENT_FORMATS, CONTENT_FORMAT_FIELDS } from "@brandgills/shared";
import { AiTextarea } from "@/components/ai/AiTextarea";

const PAYMENT_TERMS_PRESETS = ["100% on approval, secured by BrandGills", "50% upfront, 50% on approval", "Net 15 after content approval", "Custom"];
const USAGE_RIGHTS_PRESETS = ["Organic use only, 6 months", "Organic + paid ads (whitelisting), 6 months", "Exclusive usage rights, 12 months", "Custom"];

export function InviteCreatorForm({
  availableCredits,
  unlockCost,
  defaultUsername,
  lockedCreator,
  currencyCode,
}: {
  availableCredits: number;
  /** Credits charged the first time this brand works with a creator (admin-configured). */
  unlockCost: number;
  defaultUsername?: string;
  /** Opened from a creator's card before unlocking: the offer goes to them by id, their username stays hidden. */
  lockedCreator?: { id: string; name: string };
  /** The brand's own currency — the offer is typed in it (stored in INR). */
  currencyCode: string;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(createCollaboration, undefined);
  const [selectedFormats, setSelectedFormats] = useState<string[]>([]);
  const [paymentPreset, setPaymentPreset] = useState(PAYMENT_TERMS_PRESETS[0]);
  const [usagePreset, setUsagePreset] = useState(USAGE_RIGHTS_PRESETS[0]);
  // A deadline can't be in the past.
  const [today] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });

  function toggleFormat(format: string) {
    setSelectedFormats((prev) => (prev.includes(format) ? prev.filter((f) => f !== format) : [...prev, format]));
  }

  return (
    <form action={formAction} className="card">
      {state?.error && <div className="auth-error">{state.error}</div>}

      <div className="alert-banner info mb-16">
        <div className="ab-title">First collaboration with a new creator costs {unlockCost} credits</div>
        You have {availableCredits} credits available. Working with the same creator again is free.
      </div>

      <div className="form-section">
        <div className="form-section-title">
          <span className="section-kicker">Creator</span>
          <h4>Who is this invitation for?</h4>
        </div>
        <div className="field-grid">
          {lockedCreator ? (
            <div className="field">
              <label htmlFor="creator_locked">Creator</label>
              <input id="creator_locked" type="text" value={lockedCreator.name} readOnly />
              <input type="hidden" name="creator_id" value={lockedCreator.id} />
              <div className="hint">Their name and username are shown once this offer is sent.</div>
            </div>
          ) : (
            <div className="field">
              <label htmlFor="creator_username">
                Creator Username <span className="req">*</span>
              </label>
              <input id="creator_username" name="creator_username" type="text" placeholder="@ananya.creates" defaultValue={defaultUsername} required />
              <div className="hint">Ask the creator for their BrandGills username, or find it on their media kit link.</div>
            </div>
          )}
          <div className="field">
            <label htmlFor="platform">
              Platform <span className="req">*</span>
            </label>
            <select id="platform" name="platform" defaultValue="" required>
              <option value="" disabled>
                Choose a platform
              </option>
              {CAMPAIGN_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="form-section">
        <div className="form-section-title">
          <span className="section-kicker">Content & Deliverables</span>
          <h4>What should the creator produce?</h4>
        </div>
        <div className="field">
          <label>
            Content Formats <span className="req">*</span>
          </label>
          <div className="chip-select">
            {CAMPAIGN_CONTENT_FORMATS.map((f) => (
              <label className="chip-opt" key={f}>
                <input type="checkbox" name="content_formats" value={f} checked={selectedFormats.includes(f)} onChange={() => toggleFormat(f)} />
                {f}
              </label>
            ))}
          </div>
          <div className="hint">Pick at least one — details for each appear below.</div>

          <div className="format-detail-grid">
            {selectedFormats.map((format) => (
            <div className="format-detail-block" key={format}>
              <div className="fdb-title">{format} Details</div>
              <div className="field-grid">
                {CONTENT_FORMAT_FIELDS[format as keyof typeof CONTENT_FORMAT_FIELDS].map((field) => (
                  <div className="field" key={field.key}>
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
        </div>
        <div className="field">
          <label htmlFor="deliverables_notes">Additional Deliverable Notes</label>
          <AiTextarea id="deliverables_notes" suggest="deliverable_notes" name="deliverables_notes" placeholder="Any extra detail not covered above — tone, must-show shots, hashtags…" />
        </div>
      </div>

      <div className="form-section">
        <div className="form-section-title">
          <span className="section-kicker">Offer & Terms</span>
          <h4>What are you offering, and by when?</h4>
        </div>
        <div className="field-grid-offer">
          <div className="field">
            <label htmlFor="amount">
              Offer Amount ({currencyCode}) <span className="req">*</span>
            </label>
            <input id="amount" name="amount" type="number" min="0.01" step="0.01" placeholder={currencyCode === "INR" ? "15000" : "1000"} required />
            <div className="hint">Secured once the creator accepts and both sides sign.</div>
          </div>
          <div className="field">
            <label htmlFor="deadline">
              Deadline <span className="req">*</span>
            </label>
            <DatePicker id="deadline" name="deadline" min={today} required />
          </div>
          <div className="field">
            <label htmlFor="payment_terms_preset">Payment Terms</label>
            <select id="payment_terms_preset" name="payment_terms_preset" value={paymentPreset} onChange={(e) => setPaymentPreset(e.target.value)}>
              {PAYMENT_TERMS_PRESETS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            {paymentPreset === "Custom" && (
              <input
                className="mt-8"
                name="payment_terms_custom"
                type="text"
                placeholder="Describe your payment terms"
                required
              />
            )}
          </div>
          <div className="field">
            <label htmlFor="usage_rights_preset">Usage Rights</label>
            <select id="usage_rights_preset" name="usage_rights_preset" value={usagePreset} onChange={(e) => setUsagePreset(e.target.value)}>
              {USAGE_RIGHTS_PRESETS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            {usagePreset === "Custom" && (
              <input className="mt-8" name="usage_rights_custom" type="text" placeholder="Describe usage rights" required />
            )}
          </div>
        </div>
      </div>

      <div className="form-section">
        <div className="form-section-title">
          <span className="section-kicker">Message to Creator</span>
          <h4>Introduce yourself and set expectations</h4>
        </div>
        <div className="input-row">
          <div className="field">
            <label htmlFor="guidelines">Content Guidelines (Do&rsquo;s &amp; Don&rsquo;ts)</label>
            <AiTextarea id="guidelines" suggest="guidelines" name="guidelines" placeholder="e.g. Show the product in natural light. Avoid mentioning competitor brands." />
          </div>
          <div className="field">
            <label htmlFor="message">Message to the Creator</label>
            <AiTextarea id="message" suggest="invite_message" name="message" placeholder="Introduce yourself and the campaign" />
          </div>
        </div>
      </div>

      <button className="btn btn-gold mt-8" type="submit" disabled={pending}>
        {pending ? "Sending…" : "Send Invitation"}
      </button>
    </form>
  );
}
