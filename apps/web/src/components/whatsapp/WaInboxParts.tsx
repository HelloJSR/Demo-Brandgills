"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import type { WaTemplateChoice } from "@/lib/actions/whatsapp";
import {
  CONTACT_NAME,
  WA_CONVERSATION_STATUSES,
  dynamicButtons,
  formatPhone,
  headerNeedsValue,
  renderTemplate,
  replyWindowMsLeft,
  templateVariables,
  type WaConversation,
  type WaConversationStatus,
  type WaLabel,
  type WaTemplate,
} from "@/lib/whatsapp/types";
import { WaBubble, WaPhone } from "@/components/whatsapp/WaBubble";

export function LabelChip({ name, labels }: { name: string; labels: WaLabel[] }) {
  const color = labels.find((l) => l.name === name)?.color ?? "var(--color-muted)";
  return (
    <span className="wa-label" style={{ color }}>
      <i>{name}</i>
    </span>
  );
}

/** Popover listing every label, with a check on the ones this chat has. */
export function LabelPicker({ labels, active, onToggle, onManage }: { labels: WaLabel[]; active: string[]; onToggle: (name: string) => void; onManage: () => void }) {
  return (
    <span className="wa-menu wide" role="menu">
      <span className="wa-menu-title">Labels</span>
      {labels.length === 0 && <span className="wa-menu-note">No labels yet. Create your first one.</span>}
      {labels.map((l) => (
        <button key={l.id} type="button" role="menuitemcheckbox" aria-checked={active.includes(l.name)} onClick={() => onToggle(l.name)}>
          <span className="wa-label" style={{ color: l.color }}>
            <i>{l.name}</i>
          </span>
          {active.includes(l.name) && <Icon name="check" size={12} />}
        </button>
      ))}
      <button type="button" className="manage" onClick={onManage}>
        <Icon name="settings" size={12} /> Manage labels
      </button>
    </span>
  );
}

/** Header chip: "21h left to reply", amber under 2 hours, red under 30 minutes, "Window closed" once it runs out. */
export function WindowTimer({ lastInboundAt, serverNow }: { lastInboundAt: string | null; serverNow: number }) {
  // Starts from the server's clock (so the first paint matches) and ticks every 30 seconds.
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  const left = replyWindowMsLeft(lastInboundAt, now);
  if (left <= 0)
    return (
      <span className="wa-chip closed">
        <Icon name="clock" size={12} /> Window closed · template only
      </span>
    );
  const mins = Math.ceil(left / 60_000);
  const text = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60 ? `${mins % 60}m ` : ""}left to reply` : `${mins}m left to reply`;
  return (
    <span className={`wa-chip ${mins < 30 ? "closed" : mins < 120 ? "warn" : "live"}`}>
      <Icon name="clock" size={12} /> {text}
    </span>
  );
}

/**
 * Shown instead of the free-text composer when the 24-hour window is closed
 * (or on request): WhatsApp only allows an approved template then. Variable,
 * header and button values are collected here.
 */
export function TemplatePickerBar({
  templates,
  contact,
  busy,
  onSend,
  onBack,
}: {
  templates: WaTemplate[];
  contact: { name: string | null; phone: string };
  busy: boolean;
  onSend: (choice: WaTemplateChoice) => void;
  /** Present when the free-text composer is also available. */
  onBack?: () => void;
}) {
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const template = templates.find((t) => t.id === templateId);
  const start = (t: WaTemplate | undefined) => ({
    // The first variable gets the customer's name when we know it.
    variables: Object.fromEntries(templateVariables(t?.body ?? "").map((v, i) => [v, i === 0 && contact.name ? contact.name : ""])) as Record<string, string>,
    headerValue: "",
    buttonValues: [] as string[],
  });
  const [values, setValues] = useState(() => start(templates[0]));
  const [error, setError] = useState("");

  if (!templates.length) {
    return (
      <div className="wa-template-bar">
        <p className="wa-muted">No approved templates yet. Create one in the Templates tab.</p>
        {onBack && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onBack}>
            Back to chat
          </button>
        )}
      </div>
    );
  }
  const names = templateVariables(template?.body ?? "");
  const dyn = dynamicButtons(template?.buttons ?? []);
  const media = !!template && template.header_type !== "text" && template.header_type !== "none";

  function send() {
    if (!template) return;
    if (names.some((n) => !values.variables[n]?.trim())) return setError("Fill in every variable before sending");
    if (headerNeedsValue(template) && template.header_type === "text" && !values.headerValue.trim()) return setError("Fill in the header text");
    if (dyn.some((_, i) => !values.buttonValues[i]?.trim())) return setError("Fill in the button values");
    setError("");
    onSend({ templateId: template.id, variables: values.variables, headerValue: values.headerValue.trim(), buttonValues: values.buttonValues.map((v) => (v ?? "").trim()) });
  }

  return (
    <div className="wa-template-bar">
      <div className="wa-template-bar-form">
        <div className="wa-template-bar-top">
          <select
            value={templateId}
            onChange={(e) => {
              setTemplateId(e.target.value);
              setValues(start(templates.find((t) => t.id === e.target.value)));
              setError("");
            }}
            aria-label="Template"
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          {onBack && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onBack}>
              Back to chat
            </button>
          )}
        </div>
        {template && headerNeedsValue(template) && (
          <input
            value={values.headerValue}
            onChange={(e) => setValues((v) => ({ ...v, headerValue: e.target.value }))}
            placeholder={media ? `Public link to the ${template.header_type} (empty = the sample file)` : "Header text"}
            aria-label="Header value"
          />
        )}
        {names.map((n) => (
          <div className="wa-var-row" key={n}>
            <code>{`{{${n}}}`}</code>
            <input value={values.variables[n] ?? ""} onChange={(e) => setValues((v) => ({ ...v, variables: { ...v.variables, [n]: e.target.value } }))} placeholder={`Value for {{${n}}}`} aria-label={`Value for variable ${n}`} />
          </div>
        ))}
        {dyn.map(({ button }, i) => (
          <input
            key={i}
            value={values.buttonValues[i] ?? ""}
            onChange={(e) => setValues((v) => ({ ...v, buttonValues: Object.assign([...v.buttonValues], { [i]: e.target.value }) }))}
            placeholder={button.type === "copy_code" ? "Offer code" : `Link ending for "${button.text}"`}
            aria-label="Button value"
          />
        ))}
        {error && <div className="wa-field-err">{error}</div>}
        <button type="button" className="btn btn-gold" onClick={send} disabled={busy}>
          <Icon name="send" size={13} /> {busy ? "Sending…" : "Send template"}
        </button>
      </div>
      {template && (
        <WaPhone small>
          <WaBubble
            direction="in"
            headerType={template.header_type}
            header={template.header_type === "text" ? (template.header_text ?? "").replace(/\{\{\s*1\s*\}\}/, values.headerValue || "{{1}}") : null}
            headerMedia={template.header_type === "image" ? values.headerValue || template.header_media_url : null}
            body={renderTemplate(template.body, Object.fromEntries(Object.entries(values.variables).map(([k, v]) => [k, v === CONTACT_NAME ? (contact.name ?? "") : v])), contact)}
            footer={template.footer}
            buttons={template.buttons}
          />
        </WaPhone>
      )}
    </div>
  );
}

/** "Create lead": save who this chat is with (name) and tag the contact as a lead. */
export function LeadModal({ name, phone, busy, error, onClose, onSave }: { name: string; phone: string; busy: boolean; error: string; onClose: () => void; onSave: (name: string) => void }) {
  const [value, setValue] = useState(name);
  return (
    <Modal open onClose={onClose} title="Create lead">
      <p className="wa-muted">Saves this chat&apos;s contact as a lead, so you can find them again with the “lead” tag in Contacts.</p>
      <div className="field">
        <label htmlFor="wa_lead_name">Name</label>
        <input id="wa_lead_name" value={value} onChange={(e) => setValue(e.target.value.slice(0, 120))} placeholder="Customer name" autoFocus onKeyDown={(e) => e.key === "Enter" && value.trim() && !busy && onSave(value)} />
      </div>
      <div className="field">
        <label htmlFor="wa_lead_phone">WhatsApp number</label>
        <input id="wa_lead_phone" value={formatPhone(phone)} readOnly />
      </div>
      {error && <div className="wa-notice err">{error}</div>}
      <div className="wa-form-actions end">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn btn-gold" disabled={busy || !value.trim()} onClick={() => onSave(value)}>
          {busy ? "Saving…" : "Save lead"}
        </button>
      </div>
    </Modal>
  );
}

/** Right-hand "Contact info" drawer: the contact, its labels, who it is assigned to and its status. */
export function InfoPanel({
  conversation,
  labels,
  meId,
  busy,
  onClose,
  onToggleLabel,
  onManageLabels,
  onAssign,
  onStatus,
  onCopy,
}: {
  conversation: WaConversation;
  labels: WaLabel[];
  meId: string;
  busy: boolean;
  onClose: () => void;
  onToggleLabel: (name: string) => void;
  onManageLabels: () => void;
  onAssign: (to: "me" | "none") => void;
  onStatus: (status: WaConversationStatus) => void;
  onCopy: () => void;
}) {
  const c = conversation.contact;
  return (
    <aside className="wa-info" aria-label="Contact info">
      <div className="wa-info-head">
        <b>Contact info</b>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close contact info">
          <Icon name="close" size={15} />
        </button>
      </div>
      <div className="wa-info-body">
        <section className="wa-info-id">
          <span className="wa-av lg">
            <Icon name="creators" size={28} />
          </span>
          <b>{c.name || "Unknown"}</b>
          <span className="wa-muted">{formatPhone(c.phone)}</span>
          {!c.opted_in && <span className="badge badge-neutral">Opted out</span>}
          <div className="wa-toolbar-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={onCopy}>
              <Icon name="copy" size={12} /> Copy number
            </button>
            <a className="btn btn-secondary btn-sm" href={`tel:+${c.phone}`}>
              <Icon name="phone" size={12} /> Call
            </a>
          </div>
        </section>

        <section>
          <h4>Labels</h4>
          <div className="wa-tags">
            {labels.map((l) => {
              const on = conversation.labels.includes(l.name);
              return (
                <button key={l.id} type="button" className={`wa-label pick${on ? " on" : ""}`} style={{ color: l.color }} disabled={busy} onClick={() => onToggleLabel(l.name)} aria-pressed={on}>
                  <i>{l.name}</i>
                  {on && <Icon name="check" size={10} />}
                </button>
              );
            })}
            <button type="button" className="wa-link-btn" onClick={onManageLabels}>
              <Icon name="settings" size={11} /> Manage
            </button>
          </div>
        </section>

        <section className="wa-info-grid">
          <div>
            <h4>Assigned to</h4>
            <p>{conversation.assigneeName ?? "Unassigned"}</p>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => onAssign(conversation.assigned_to === meId ? "none" : "me")}>
              {conversation.assigned_to === meId ? "Unassign me" : "Assign to me"}
            </button>
          </div>
          <div>
            <h4>Status</h4>
            <div className="wa-seg">
              {WA_CONVERSATION_STATUSES.map((s) => (
                <button key={s.key} type="button" className={conversation.status === s.key ? "on" : ""} disabled={busy} onClick={() => onStatus(s.key)}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {c.tags.length > 0 && (
          <section>
            <h4>Contact tags</h4>
            <div className="wa-tags">
              {c.tags.map((t) => (
                <span key={t} className="wa-pill">
                  {t}
                </span>
              ))}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
}
