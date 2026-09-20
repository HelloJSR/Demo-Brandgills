"use client";

import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { ThemeCheckbox } from "@/components/ui/ThemeCheckbox";
import { CAMPAIGN_CATEGORIES, FOLLOWER_TIERS } from "@brandgills/shared";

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

export function EmailMarketingPanel({ networkCount }: { networkCount: number }) {
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [segmentCategories, setSegmentCategories] = useState<string[]>([]);
  const [segmentTiers, setSegmentTiers] = useState<string[]>([]);
  const [autoNotify, setAutoNotify] = useState(false);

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
                <input type="checkbox" checked={segmentCategories.includes(c)} onChange={() => toggleCategory(c)} />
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
                <input type="checkbox" checked={segmentTiers.includes(t.value)} onChange={() => toggleTier(t.value)} />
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
        <div className="field">
          <label htmlFor="email_subject">Subject</label>
          <input id="email_subject" type="text" placeholder="Subject line…" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="email_message">Message</label>
          <textarea
            id="email_message"
            rows={5}
            placeholder="Pick a template above, or write your own message…"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <div className="hint">{"{{ }}"} placeholders are filled in automatically per creator once an email provider is connected.</div>
        </div>
        <button type="button" className="btn btn-gold mt-16" disabled title="Coming soon — waiting on an email provider">
          <Icon name="send" size={14} /> Send Email
        </button>
      </div>

      <div className="card">
        <div className="card-header">
          <h3>Automatic Notifications</h3>
        </div>
        <ThemeCheckbox
          checked={autoNotify}
          onChange={setAutoNotify}
          label="Automatically email matching creators when a new campaign goes live"
        />
        <div className="hint mt-8">This is a preview of the setting — it will start working once an email provider is connected.</div>
      </div>
    </>
  );
}
