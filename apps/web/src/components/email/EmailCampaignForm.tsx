"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { saveEmailCampaign } from "@/lib/actions/email-suite";
import type { EmailTemplate } from "@/lib/email-suite/types";
import { EmailMessageFields } from "@/components/email/EmailFields";
import { TagChip } from "@/components/whatsapp/WaContacts";

export interface CampaignDraft {
  id?: string;
  name: string;
  subject: string;
  body: string;
  templateId: string | null;
  tags: string[];
}

export function EmailCampaignForm({
  initial,
  templates,
  subscribedTags,
  base,
  brandName,
  sender,
  live,
}: {
  initial: CampaignDraft;
  templates: EmailTemplate[];
  /** The tags of every subscribed contact (one list per person): the audience size is counted from these. */
  subscribedTags: string[][];
  base: string;
  brandName: string;
  sender: string;
  live: boolean;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<CampaignDraft>(initial);
  const [audience, setAudience] = useState<"all" | "tags">(initial.tags.length ? "tags" : "all");
  const [error, setError] = useState("");
  const [busy, startBusy] = useTransition();
  const [confirm, confirmNode] = useConfirm();

  const tagCounts = new Map<string, number>();
  for (const list of subscribedTags) for (const t of list) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
  const allTags = [...tagCounts.keys()].sort((a, b) => a.localeCompare(b));
  const chosen = audience === "tags" ? draft.tags : [];
  const recipients = audience === "all" ? subscribedTags.length : subscribedTags.filter((list) => list.some((t) => chosen.includes(t))).length;

  const set = (patch: Partial<CampaignDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const toggleTag = (t: string) => set({ tags: draft.tags.includes(t) ? draft.tags.filter((x) => x !== t) : [...draft.tags, t] });

  function applyTemplate(id: string) {
    const t = templates.find((x) => x.id === id);
    if (!t) return set({ templateId: null });
    set({ templateId: t.id, subject: t.subject, body: t.body, name: draft.name || t.name });
  }

  function save(send: boolean) {
    setError("");
    startBusy(async () => {
      if (send) {
        if (recipients === 0) return setError("No subscribed contacts match this audience yet.");
        const ok = await confirm({
          title: "Send campaign",
          message: live
            ? `Send “${draft.name || "this campaign"}” to ${recipients.toLocaleString("en-IN")} subscribed contact${recipients === 1 ? "" : "s"} now?`
            : `Queue “${draft.name || "this campaign"}” for ${recipients.toLocaleString("en-IN")} contact${recipients === 1 ? "" : "s"}? The email provider isn't connected yet, so they go out once it is.`,
          confirmLabel: live ? "Send now" : "Queue it",
        });
        if (!ok) return;
      }
      const res = await saveEmailCampaign({ id: draft.id, name: draft.name, subject: draft.subject, body: draft.body, templateId: draft.templateId, audience: audience === "all" ? { all: true } : { all: false, tags: draft.tags }, send });
      // Saved, but the next press must update this draft rather than create another one.
      if (res?.id) set({ id: res.id });
      if (res?.error && res.status !== "failed") return setError(res.error);
      if (res?.id) router.push(`${base}/campaigns/${res.id}`);
      else if (res?.error) setError(res.error);
    });
  }

  return (
    <div className="wa-page">
      {confirmNode}
      <div className="wa-toolbar">
        <Link href={`${base}/campaigns`} className="wa-viewall">
          ← Back to Campaigns
        </Link>
      </div>

      <section className="wa-card em-form">
        <h2>{draft.id ? "Edit Campaign" : "New Campaign"}</h2>

        <div className="wa-detail-grid">
          <div className="field">
            <label htmlFor="ecf_name">
              Campaign name <span className="req">*</span>
            </label>
            <input id="ecf_name" value={draft.name} maxLength={100} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Diwali offer" autoFocus={!draft.id} />
            <div className="hint">Only you see this name.</div>
          </div>
          <div className="field">
            <label htmlFor="ecf_tpl">Start from a template</label>
            <select id="ecf_tpl" value={draft.templateId ?? ""} onChange={(e) => applyTemplate(e.target.value)}>
              <option value="">{templates.length ? "Write from scratch" : "No templates saved yet"}</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <EmailMessageFields idPrefix="ecf" subject={draft.subject} body={draft.body} onSubject={(subject) => set({ subject })} onBody={(body) => set({ body })} brandName={brandName} sender={sender} />

        <div className="field">
          <label>Who gets it</label>
          <div className="em-aud">
            <label className={`em-aud-opt${audience === "all" ? " on" : ""}`}>
              <input type="radio" name="aud" checked={audience === "all"} onChange={() => setAudience("all")} />
              <span>
                <b>All subscribers</b>
                <small>{subscribedTags.length.toLocaleString("en-IN")} people</small>
              </span>
            </label>
            <label className={`em-aud-opt${audience === "tags" ? " on" : ""}`}>
              <input type="radio" name="aud" checked={audience === "tags"} onChange={() => setAudience("tags")} />
              <span>
                <b>Only certain tags</b>
                <small>{allTags.length ? "Pick one or more groups" : "Add tags in Audience first"}</small>
              </span>
            </label>
          </div>
          {audience === "tags" && (
            <div className="em-chips em-tagpick">
              {allTags.map((t) => (
                <button type="button" key={t} className={`em-chip${draft.tags.includes(t) ? " on" : ""}`} aria-pressed={draft.tags.includes(t)} onClick={() => toggleTag(t)}>
                  <TagChip name={t} /> <small>{tagCounts.get(t)}</small>
                </button>
              ))}
            </div>
          )}
          <p className="em-reach">
            <Icon name="users" size={14} /> This reaches <b>{recipients.toLocaleString("en-IN")}</b> subscribed contact{recipients === 1 ? "" : "s"}. People who unsubscribed are always skipped.
          </p>
        </div>

        {error && <div className="wa-notice err">{error}</div>}
        <div className="wa-form-actions end">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => save(false)}>
            Save draft
          </button>
          <button type="button" className="btn btn-gold" disabled={busy} onClick={() => save(true)}>
            <Icon name="send" size={13} /> {busy ? "Working…" : live ? "Send campaign" : "Queue campaign"}
          </button>
        </div>
      </section>
    </div>
  );
}
