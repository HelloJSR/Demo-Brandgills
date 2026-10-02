"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { queueMarketingCampaign, sendMarketingCampaign, setMarketingAutoNotify, type ActionState } from "@/lib/actions/marketing";
import { Icon } from "@/components/icons/Icon";
import { ThemeCheckbox } from "@/components/ui/ThemeCheckbox";
import { fmtDateTime } from "@/lib/format";
import { CAMPAIGN_CATEGORIES, FOLLOWER_TIERS } from "@brandgills/shared";
import type { MarketingCampaignRow } from "@/lib/marketing-data";
import { AiTextarea } from "@/components/ai/AiTextarea";

const TEMPLATES = [
  {
    id: "campaign_invite",
    title: "Campaign Invite",
    subject: "A new campaign that's a great fit for you",
    body: "Hi {{creator_name}},\n\nWe just launched a new campaign that looks like a great fit for you — check it out and apply here: {{campaign_link}}",
  },
  {
    id: "deadline_reminder",
    title: "Deadline Reminder",
    subject: "Application deadline coming up",
    body: "Hi {{creator_name}},\n\nJust a friendly reminder — the application deadline for \"{{campaign_title}}\" is coming up on {{deadline_date}}.",
  },
  {
    id: "payment_confirmation",
    title: "Payment Confirmation",
    subject: "Your payout has been released",
    body: "Hi {{creator_name}},\n\nGreat news! Your payout of {{amount}} for \"{{campaign_title}}\" has been released. Thanks for the great work!",
  },
  {
    id: "deliverable_feedback",
    title: "Deliverable Feedback",
    subject: "Feedback on your latest submission",
    body: "Hi {{creator_name}},\n\nWe reviewed your latest submission for \"{{campaign_title}}\" — a couple of small notes are waiting for you in the app.",
  },
];

const STATUS_LABEL: Record<string, string> = { queued: "Queued", sent: "Sent", failed: "Failed", cancelled: "Cancelled" };

function SendNowButton({ campaignId }: { campaignId: string }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(sendMarketingCampaign, undefined);
  return (
    <form action={formAction} style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <input type="hidden" name="campaign_id" value={campaignId} />
      {state?.error && <span className="text-xs" style={{ color: "var(--color-danger)" }}>{state.error}</span>}
      <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>
        <Icon name="send" size={12} /> {pending ? "Sending…" : "Send Now"}
      </button>
    </form>
  );
}

export function EmailMarketingPanel({
  networkCount,
  campaigns,
  autoNotify,
  providerConnected,
}: {
  networkCount: number;
  campaigns: MarketingCampaignRow[];
  autoNotify: boolean;
  providerConnected: boolean;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(queueMarketingCampaign, undefined);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [segmentCategories, setSegmentCategories] = useState<string[]>([]);
  const [segmentTiers, setSegmentTiers] = useState<string[]>([]);
  const [autoNotifyLocal, setAutoNotifyLocal] = useState(autoNotify);
  const formRef = useRef<HTMLFormElement>(null);

  function pickTemplate(id: string) {
    const template = TEMPLATES.find((t) => t.id === id);
    if (!template) return;
    setSelectedTemplateId(id);
    setSubject(template.subject);
    setMessage(template.body);
  }

  function toggleCategory(c: string) {
    setSegmentCategories((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  }
  function toggleTier(t: string) {
    setSegmentTiers((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  }
  function handleAutoNotifyChange(next: boolean) {
    setAutoNotifyLocal(next);
    void setMarketingAutoNotify("email", next);
  }

  useEffect(() => {
    if (!state?.success) return;
    setSubject("");
    setMessage("");
    setSelectedTemplateId(null);
    setSegmentCategories([]);
    setSegmentTiers([]);
    formRef.current?.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <>
      <div className="card mb-16">
        <div className="card-header">
          <h3>Email Templates</h3>
        </div>
        <p className="text-sm text-muted mb-16">Pick a starting point, then edit it below before sending.</p>
        <div className="grid grid-2 gap-12">
          {TEMPLATES.map((t) => (
            <button
              type="button"
              key={t.id}
              className={`wa-template-card${selectedTemplateId === t.id ? " active" : ""}`}
              onClick={() => pickTemplate(t.id)}
            >
              <div className="wa-template-title">
                <Icon name="mail" size={13} /> {t.title}
              </div>
              <p>{t.subject}</p>
            </button>
          ))}
        </div>
      </div>

      <form ref={formRef} action={formAction}>
        <input type="hidden" name="channel" value="email" />
        <input type="hidden" name="template_id" value={selectedTemplateId ?? ""} />

        <div className="card mb-16">
          <div className="card-header">
            <h3>Who Gets This</h3>
          </div>
          <p className="text-sm text-muted mb-16">
            Narrow your email by category or follower tier — or leave everything unchecked to reach your whole network ({networkCount} creator
            {networkCount === 1 ? "" : "s"}).
          </p>
          <div className="field">
            <label>Category</label>
            <div className="chip-select">
              {CAMPAIGN_CATEGORIES.map((c) => (
                <label className="chip-opt" key={c}>
                  <input type="checkbox" name="segment_categories" value={c} checked={segmentCategories.includes(c)} onChange={() => toggleCategory(c)} />
                  {c}
                </label>
              ))}
            </div>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Follower Tier</label>
            <div className="chip-select">
              {FOLLOWER_TIERS.map((t) => (
                <label className="chip-opt" key={t.value}>
                  <input type="checkbox" name="segment_tiers" value={t.value} checked={segmentTiers.includes(t.value)} onChange={() => toggleTier(t.value)} />
                  {t.label}
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="card mb-16">
          <div className="card-header">
            <h3>Compose Email</h3>
          </div>
          {state?.error && <div className="auth-error mb-8">{state.error}</div>}
          {state?.success && (
            <div className="badge badge-success mb-8" style={{ display: "flex" }}>
              {state.success}
            </div>
          )}
          <div className="field">
            <label htmlFor="email_subject">Subject</label>
            <input id="email_subject" name="subject" type="text" placeholder="Subject line…" value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="email_message">Message</label>
            <AiTextarea
              id="email_message"
              name="body"
              rows={5}
              placeholder="Pick a template above, or write your own message…"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
            <div className="hint">{"{{ }}"} placeholders are filled in automatically per creator once an email provider is connected.</div>
          </div>
          <button type="submit" className="btn btn-gold mt-16" disabled={pending || !message.trim() || !subject.trim()}>
            <Icon name="send" size={14} /> {pending ? "Queuing…" : "Queue Email"}
          </button>
        </div>
      </form>

      <div className="card mb-16">
        <div className="card-header">
          <h3>Automatic Notifications</h3>
        </div>
        <ThemeCheckbox
          checked={autoNotifyLocal}
          onChange={handleAutoNotifyChange}
          label="Automatically email matching creators when a new campaign goes live"
        />
        <div className="hint mt-8">Saved — will start sending once an email provider is connected.</div>
      </div>

      {campaigns.length > 0 && (
        <div className="card">
          <div className="card-header">
            <h3>Recent Emails</h3>
          </div>
          <div className="mkt-campaign-list">
            {campaigns.map((c) => (
              <div className="mkt-campaign-row" key={c.id}>
                <div className="mkt-campaign-row-body">
                  <b>{c.subject}</b>
                  <span className="text-xs text-muted">
                    {c.recipientCount} recipient{c.recipientCount === 1 ? "" : "s"} · {fmtDateTime(c.createdAt)}
                  </span>
                </div>
                {providerConnected && c.status === "queued" ? (
                  <SendNowButton campaignId={c.id} />
                ) : (
                  <span className={`badge badge-${c.status === "sent" ? "success" : c.status === "failed" ? "danger" : "warning"}`}>
                    {STATUS_LABEL[c.status] ?? c.status}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
