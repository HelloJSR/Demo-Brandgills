"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { applyToCampaign, type ActionState } from "@/lib/actions/applications";
import { aiAssist } from "@/lib/actions/ai-assist";
import { useAiTools } from "@/components/ai/useAiTools";
import { RichTextEditor } from "@/components/ui/RichTextEditor";
import { RichText } from "@/components/ui/RichText";
import { PITCH_TEMPLATES } from "@/lib/editor-templates";
import { countWordsOf } from "@/lib/markdown-lite";
import { Icon } from "@/components/icons/Icon";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";
import { daysLeftLabel } from "@/components/campaigns/CollabCard";

// Creator → Apply to a campaign. The pitch gets the help: the brief at a
// glance, an AI draft built from the creator's profile + the brief, starter
// lines, a live "pitch strength" check and a preview of what the brand sees.
// What's submitted is unchanged — quote + notes.

export interface ApplyContext {
  campaignTitle: string;
  brandName: string;
  brandLogoUrl: string | null;
  brandVerified: boolean;
  deliverables: string[];
  platforms: string[];
  category: string | null;
  brief: string | null;
  deadline: string | null;
  /** Listed payout per creator in the creator's own currency (null = not set). */
  payoutLocal: number | null;
  payoutLabel: string | null;
  creatorName: string;
  creatorAvatarUrl: string | null;
  /** One-line summary of the creator for the AI (niche, location, followers…). */
  creatorSummary: string;
}

const STARTERS: { label: string; line: string }[] = [
  { label: "Why I'm a fit", line: "Why I'm a great fit: " },
  { label: "Similar work", line: "Similar work I've done: " },
  { label: "My content idea", line: "My content idea for this campaign: " },
  { label: "Audience match", line: "My audience: " },
  { label: "Availability", line: "Availability: I can deliver by " },
];

const PLACEHOLDER =
  "e.g. Hi team! I create skincare reels for 42K followers (68% women, 18–34, mostly Bangalore). Idea: a 30-sec morning-routine reel featuring your serum, with a before/after close-up. I can post by 18 Oct.";

const CHECKS: { label: string; test: RegExp }[] = [
  { label: "Mentions your audience", test: /\b(follower|audience|views?|engagement|reach|subscribers?|\d+(\.\d+)?\s?k\b|\d+%)/i },
  { label: "Has a content idea", test: /\b(idea|concept|reel|video|short|story|post|carousel|unboxing|tutorial|review|showcase|feature)/i },
  { label: "Gives a date / availability", test: /\b(available|availability|deliver|post (by|on)|by \d|next week|this week|within|\d+\s?days?|\d{1,2}\s?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))/i },
  { label: "Points to past work", test: /(https?:\/\/|www\.|worked with|previous(ly)?|past (work|campaign|collab)|portfolio|collaborated|brands like)/i },
];


export function ApplyCampaignForm({ campaignId, currencySymbol, context }: { campaignId: string; currencySymbol: string; context: ApplyContext }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(applyToCampaign, undefined);
  const [quote, setQuote] = useState("");
  const [pitch, setPitch] = useState("");
  const [undo, setUndo] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiPending, startAi] = useTransition();
  // AI isn't launched for creators yet (lib/ai-launch.ts).
  const aiOn = useAiTools();
  const [showPreview, setShowPreview] = useState(false);

  const cur = currencySymbol.trim();
  const timeLeft = daysLeftLabel(context.deadline, "Closed");
  const words = countWordsOf(pitch);
  const passed = CHECKS.map((c) => c.test.test(pitch));
  const lengthOk = words >= 50 && words <= 150;
  const score = passed.filter(Boolean).length + (lengthOk ? 1 : 0); // 0–5
  const strength = !pitch.trim() ? null : score >= 5 ? "Strong" : score >= 3 ? "Good" : score >= 2 ? "Okay" : "Weak";

  const aiContext = useMemo(
    () =>
      [
        `Campaign: "${context.campaignTitle}" by ${context.brandName}`,
        context.category && `Category: ${context.category}`,
        context.deliverables.length && `Deliverables: ${context.deliverables.join(", ")}`,
        context.platforms.length && `Platforms: ${context.platforms.join(", ")}`,
        context.payoutLabel && `Listed payout per creator: ${context.payoutLabel}`,
        context.brief && `Brief: ${context.brief.slice(0, 700)}`,
        `About me (the creator): ${context.creatorSummary}`,
      ]
        .filter(Boolean)
        .join("\n"),
    [context],
  );

  function addStarter(line: string) {
    setPitch((p) => (p.trim() ? `${p.replace(/\s+$/, "")}\n${line}` : line));
  }

  function writeWithAi() {
    setAiError(null);
    const before = pitch;
    startAi(async () => {
      const res = await aiAssist({
        mode: before.trim() ? "improve" : "write",
        field: "Pitch / message to the brand when applying to their campaign (60–120 words, first person, specific, no subject line or signature)",
        hint: "Why I'm a fit, my audience, a concrete content idea for this brief, and when I can deliver.",
        current: before,
        context: aiContext,
        maxLength: 2000,
      });
      if ("error" in res) return setAiError(res.error);
      setUndo(before);
      setPitch(res.text);
    });
  }

  const quoteChips = context.payoutLocal
    ? [
        { label: "Listed payout", value: "" },
        { label: "+10%", value: String(Math.round(context.payoutLocal * 1.1)) },
        { label: "+20%", value: String(Math.round(context.payoutLocal * 1.2)) },
      ]
    : [];
  const shownAmount = quote && Number(quote) > 0 ? `${cur} ${Number(quote).toLocaleString()}` : (context.payoutLabel ?? "Listed payout");

  return (
    <form action={formAction} className="card ap-form">
      {state?.error && <div className="auth-error">{state.error}</div>}
      <input type="hidden" name="campaign_id" value={campaignId} />

      {/* 1. The brief at a glance */}
      <div className="ap-context">
        <span className="ap-logo" style={context.brandLogoUrl ? { backgroundImage: `url('${context.brandLogoUrl}')` } : undefined}>
          {!context.brandLogoUrl && <Icon name="brands" size={16} />}
        </span>
        <div className="ap-context-text">
          <b>
            Applying to &ldquo;{context.campaignTitle}&rdquo; · {context.brandName}
            {context.brandVerified && <VerifiedBadge size={14} title="Verified brand" />}
          </b>
          <small>
            {[context.deliverables.join(" + "), context.platforms.join(", "), context.payoutLabel && `${context.payoutLabel} per creator`, timeLeft && (timeLeft === "Closed" ? "applications closed" : `closes in ${timeLeft.toLowerCase()}`)]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </div>
      </div>

      {/* Quote: a barter has no rate to counter */}
      {context.payoutLocal !== null && (
      <div className="field">
        <label htmlFor="quote">Your Quote ({cur}) — optional</label>
        <input id="quote" name="quote" type="number" min="0" value={quote} onChange={(e) => setQuote(e.target.value)} placeholder={context.payoutLabel ? `Leave blank to accept ${context.payoutLabel}` : "Leave blank to accept the listed payout"} />
        {quoteChips.length > 0 && (
          <div className="ap-chips">
            {quoteChips.map((c) => (
              <button type="button" key={c.label} className={quote === c.value ? "is-on" : undefined} onClick={() => setQuote(c.value)}>
                {c.label}
                {c.value && <span>{`${cur} ${Number(c.value).toLocaleString()}`}</span>}
              </button>
            ))}
          </div>
        )}
        <div className="hint">Only fill this in if you want to counter-propose a different rate.</div>
      </div>
      )}

      {/* Pitch */}
      <div className="field">
        <div className="ap-label">
          <label htmlFor="notes">Pitch / Message to the Brand</label>
          <span>Brands read the first 2 lines first</span>
        </div>

        {/* 2. AI draft */}
        {aiOn && (
          <div className="ap-ai">
            <span>
              <Icon name="ai" size={14} /> {pitch.trim() ? "Polish your pitch with AI — sharper, more specific" : "Draft a pitch from your profile and this brief"}
            </span>
            <button type="button" onClick={writeWithAi} disabled={aiPending}>
              {aiPending ? "Writing…" : pitch.trim() ? "Improve with AI" : "Write with AI"}
            </button>
          </div>
        )}
        {aiError && <div className="ap-ai-error">{aiError}</div>}
        {undo !== null && !aiPending && (
          <div className="ap-ai-note">
            AI wrote this — read it, make it yours.{" "}
            <button
              type="button"
              onClick={() => {
                setPitch(undo);
                setUndo(null);
              }}
            >
              Undo
            </button>
          </div>
        )}

        {/* 3. Starter lines */}
        <div className="ap-chips ap-starters">
          {STARTERS.map((s) => (
            <button type="button" key={s.label} onClick={() => addStarter(s.line)}>
              + {s.label}
            </button>
          ))}
        </div>

        <RichTextEditor
          id="notes" suggest="pitch"
          name="notes"
          rows={7}
          maxLength={2000}
          value={pitch}
          onValueChange={setPitch}
          templates={PITCH_TEMPLATES}
          placeholder={PLACEHOLDER}
          aiContext={aiContext}
        />

        {/* 4. Pitch strength */}
        <div className="ap-meter">
          <span>Pitch strength</span>
          <div className={`ap-bar s-${score}`}>
            <i style={{ width: `${(score / 5) * 100}%` }} />
          </div>
          <span className="ap-meter-label">
            {strength ?? "Start writing"} · {words} {words === 1 ? "word" : "words"}
            {words > 0 && !lengthOk && <em>{words < 50 ? " (aim for 50–150)" : " (try under 150)"}</em>}
          </span>
        </div>
        <div className="ap-checks">
          {CHECKS.map((c, i) => (
            <span key={c.label} className={passed[i] ? "is-ok" : undefined}>
              <Icon name={passed[i] ? "check" : "plus"} size={11} /> {c.label}
            </span>
          ))}
        </div>
      </div>

      {/* 6. What the brand sees */}
      <button type="button" className="ap-preview-toggle" onClick={() => setShowPreview((v) => !v)} aria-expanded={showPreview}>
        <Icon name="eye" size={14} /> {showPreview ? "Hide preview" : "Preview what the brand sees"}
      </button>
      {showPreview && (
        <div className="ap-preview">
          <div className="ap-preview-head">
            <span className="ap-avatar" style={context.creatorAvatarUrl ? { backgroundImage: `url('${context.creatorAvatarUrl}')` } : undefined}>
              {!context.creatorAvatarUrl && context.creatorName.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <b>{context.creatorName}</b>
              <small>applied to {context.campaignTitle}</small>
            </div>
            <span className="ap-preview-amount">{shownAmount}</span>
          </div>
          {pitch.trim() ? <RichText text={pitch} /> : <p className="is-empty">Your pitch will appear here.</p>}
        </div>
      )}

      <button className="btn btn-gold btn-block" type="submit" disabled={pending}>
        {pending ? "Submitting…" : "Submit Application"}
      </button>
    </form>
  );
}
