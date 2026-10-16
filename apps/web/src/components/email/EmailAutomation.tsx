"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { deleteEmailAutomation, saveEmailAutomation, toggleEmailAutomation } from "@/lib/actions/email-suite";
import type { EmailAutomation as Automation, EmailTrigger } from "@/lib/email-suite/types";
import { EmailMessageFields } from "@/components/email/EmailFields";

interface Draft {
  id?: string;
  name: string;
  trigger: EmailTrigger;
  tag: string;
  subject: string;
  body: string;
}
const BLANK: Draft = { name: "", trigger: "contact_added", tag: "", subject: "", body: "" };

const when = (a: Pick<Automation, "trigger" | "tag">) => (a.trigger === "tag_added" ? `When a contact is tagged “${a.tag}”` : "When a contact is added to your audience");

export function EmailAutomation({ automations, tags, brandName, sender }: { automations: Automation[]; tags: string[]; brandName: string; sender: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, startBusy] = useTransition();
  const [confirm, confirmNode] = useConfirm();

  function save() {
    if (!draft) return;
    setError("");
    startBusy(async () => {
      const res = await saveEmailAutomation(draft);
      if (res?.error) return setError(res.error);
      setDraft(null);
      setNotice({ ok: true, text: res?.success ?? "Saved." });
      router.refresh();
    });
  }

  function toggle(a: Automation) {
    startBusy(async () => {
      const res = await toggleEmailAutomation(a.id, !a.active);
      setNotice(res?.error ? { ok: false, text: res.error } : { ok: true, text: res?.success ?? "Updated." });
      router.refresh();
    });
  }

  async function remove(a: Automation) {
    if (!(await confirm({ title: "Delete automation", message: `Delete “${a.name}”? Emails it already sent stay in your inbox log.`, confirmLabel: "Delete", tone: "danger" }))) return;
    startBusy(async () => {
      const res = await deleteEmailAutomation(a.id);
      setNotice(res?.error ? { ok: false, text: res.error } : { ok: true, text: res?.success ?? "Deleted." });
      router.refresh();
    });
  }

  return (
    <div className="wa-page">
      {confirmNode}
      <div className="wa-toolbar">
        <p className="wa-muted em-lead">
          <Icon name="rocket" size={14} /> An automation sends an email by itself, the moment something happens in your audience.
        </p>
        <button
          type="button"
          className="btn btn-gold"
          onClick={() => {
            setError("");
            setDraft(BLANK);
          }}
        >
          <Icon name="plus" size={13} /> New Automation
        </button>
      </div>

      {notice && <div className={`wa-notice ${notice.ok ? "ok" : "err"}`}>{notice.text}</div>}

      {automations.length === 0 ? (
        <div className="wa-card wa-need">
          <Icon name="rocket" size={32} />
          <b>No automations yet</b>
          <p className="wa-muted">Start with a welcome email for every new contact, or a thank-you when someone is tagged “customer”.</p>
        </div>
      ) : (
        <ul className="em-auto-list">
          {automations.map((a) => (
            <li className={`wa-card em-auto${a.active ? "" : " off"}`} key={a.id}>
              <span className="em-auto-ic">
                <Icon name="rocket" size={18} />
              </span>
              <div className="em-auto-txt">
                <b>{a.name}</b>
                <small>{when(a)}</small>
                <span className="em-auto-subject">
                  <Icon name="mail" size={12} /> {a.subject}
                </span>
              </div>
              <span className="em-auto-count">
                <b>{a.sent_count.toLocaleString("en-IN")}</b>
                <small>sent</small>
              </span>
              <button type="button" role="switch" aria-checked={a.active} aria-label={`${a.active ? "Pause" : "Switch on"} ${a.name}`} className={`em-switch${a.active ? " on" : ""}`} disabled={busy} onClick={() => toggle(a)}>
                <i />
              </button>
              <span className="em-tpl-tools">
                <button type="button" className="icon-btn" aria-label={`Edit ${a.name}`} onClick={() => { setError(""); setDraft({ id: a.id, name: a.name, trigger: a.trigger, tag: a.tag ?? "", subject: a.subject, body: a.body }); }}>
                  <Icon name="edit" size={14} />
                </button>
                <button type="button" className="icon-btn" aria-label={`Delete ${a.name}`} disabled={busy} onClick={() => void remove(a)}>
                  <Icon name="trash" size={14} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Edit Automation" : "New Automation"} wide>
        {draft && (
          <>
            <div className="wa-detail-grid">
              <div className="field">
                <label htmlFor="ea_name">
                  Name <span className="req">*</span>
                </label>
                <input id="ea_name" value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Welcome email" autoFocus />
              </div>
              <div className="field">
                <label htmlFor="ea_trigger">Send when</label>
                <select id="ea_trigger" value={draft.trigger} onChange={(e) => setDraft({ ...draft, trigger: e.target.value as EmailTrigger })}>
                  <option value="contact_added">A contact is added</option>
                  <option value="tag_added">A contact is tagged</option>
                </select>
              </div>
            </div>
            {draft.trigger === "tag_added" && (
              <div className="field">
                <label htmlFor="ea_tag">
                  Tag <span className="req">*</span>
                </label>
                <input id="ea_tag" list="ea_tags" value={draft.tag} maxLength={30} onChange={(e) => setDraft({ ...draft, tag: e.target.value })} placeholder="e.g. customer" />
                <datalist id="ea_tags">
                  {tags.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </div>
            )}
            <EmailMessageFields
              idPrefix="ea"
              subject={draft.subject}
              body={draft.body}
              onSubject={(subject) => setDraft((d) => d && { ...d, subject })}
              onBody={(body) => setDraft((d) => d && { ...d, body })}
              brandName={brandName}
              sender={sender}
            />
            <p className="wa-muted wa-small">The email goes out straight away, only to people who are subscribed, and carries your unsubscribe link.</p>
            {error && <div className="wa-notice err">{error}</div>}
            <div className="wa-form-actions end">
              <button type="button" className="btn btn-secondary" onClick={() => setDraft(null)} disabled={busy}>
                Cancel
              </button>
              <button type="button" className="btn btn-gold" onClick={save} disabled={busy}>
                {busy ? "Saving…" : "Save Automation"}
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
