"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import type { WaTemplateChoice } from "@/lib/actions/whatsapp";
import {
  CONTACT_NAME,
  WA_CONVERSATION_STATUSES,
  WA_REACTIONS,
  dynamicButtons,
  fillChatVariables,
  formatPhone,
  headerNeedsValue,
  renderTemplate,
  replyWindowMsLeft,
  templateVariables,
  type WaConversation,
  type WaConversationStatus,
  type WaLabel,
  type WaMessage,
  type WaTemplate,
} from "@/lib/whatsapp/types";
import { WaBubble, WaPhone } from "@/components/whatsapp/WaBubble";
import { fmtTime, fmtWhen } from "@/components/whatsapp/status";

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

/** Floating quick-reaction bar. */
export function ReactionPicker({ current, onPick }: { current: string | null; onPick: (emoji: string) => void }) {
  return (
    <span className="wa-react-bar" role="menu" aria-label="React to message">
      {WA_REACTIONS.map((e) => (
        <button key={e} type="button" className={current === e ? "on" : ""} onClick={() => onPick(current === e ? "" : e)} title={current === e ? "Click to remove" : `React with ${e}`}>
          {e}
        </button>
      ))}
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

const fmtBytes = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

/** Attachment preview with a caption box, shown after picking or pasting a file and before it is sent. */
export function AttachmentComposer({ file, busy, error, onCancel, onSend }: { file: File; busy: boolean; error: string; onCancel: () => void; onSend: (caption: string) => void }) {
  const [caption, setCaption] = useState("");
  // The parent keys this component by file, so the preview link is made once and released on unmount.
  const [url] = useState(() => URL.createObjectURL(file));
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const isImage = file.type.startsWith("image/");
  const isVideo = file.type.startsWith("video/");
  const audio = file.type.startsWith("audio/");

  return (
    <Modal open onClose={onCancel} title="Send attachment">
      <div className="wa-attach-preview">
        {isImage ? (
          // eslint-disable-next-line @next/next/no-img-element -- a local preview of the file being sent
          <img src={url} alt={file.name} />
        ) : isVideo ? (
          <video src={url} controls />
        ) : audio ? (
          <audio src={url} controls />
        ) : (
          <span className="wa-bubble-doc">
            <Icon name="agreement" size={20} />
            <span>{file.name}</span>
          </span>
        )}
        <small className="wa-muted">
          {file.name} · {fmtBytes(file.size)}
        </small>
      </div>
      {!audio && (
        <textarea
          rows={2}
          value={caption}
          onChange={(e) => setCaption(e.target.value.slice(0, 1024))}
          placeholder="Add a caption (optional)"
          aria-label="Caption"
          autoFocus
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (!busy) onSend(caption);
            }
          }}
        />
      )}
      {error && <div className="wa-notice err">{error}</div>}
      <div className="wa-form-actions end">
        <span className="wa-muted wa-small">Enter to send · Shift+Enter for a new line · Esc to cancel</span>
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn btn-gold" onClick={() => onSend(caption)} disabled={busy}>
          <Icon name="send" size={13} /> {busy ? "Sending…" : "Send"}
        </button>
      </div>
    </Modal>
  );
}

export function ForwardModal({ conversations, busy, onClose, onForward }: { conversations: WaConversation[]; busy: boolean; onClose: () => void; onForward: (ids: string[]) => void }) {
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const needle = search.trim().toLowerCase();
  const shown = conversations.filter((c) => !needle || (c.contact.name ?? "").toLowerCase().includes(needle) || c.contact.phone.includes(needle.replace(/\D/g, "") || needle));
  return (
    <Modal open onClose={onClose} title="Forward to…">
      <label className="wa-search">
        <Icon name="search" size={14} />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search chats…" aria-label="Search chats" autoFocus />
      </label>
      {conversations.length === 0 ? (
        <p className="wa-empty-line">No other conversations to forward to yet.</p>
      ) : (
        <ul className="wa-forward-list">
          {shown.slice(0, 100).map((c) => (
            <li key={c.id}>
              <label>
                <input
                  type="checkbox"
                  checked={picked.has(c.id)}
                  onChange={() =>
                    setPicked((prev) => {
                      const next = new Set(prev);
                      if (next.has(c.id)) next.delete(c.id);
                      else next.add(c.id);
                      return next;
                    })
                  }
                />
                <span>
                  <b>{c.contact.name || formatPhone(c.contact.phone)}</b>
                  <small>{formatPhone(c.contact.phone)}</small>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <p className="wa-muted wa-small">A chat only receives it if its 24-hour reply window is open.</p>
      <div className="wa-form-actions end">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn btn-gold" disabled={busy || picked.size === 0} onClick={() => onForward([...picked])}>
          <Icon name="send" size={13} /> {busy ? "Forwarding…" : `Forward${picked.size ? ` to ${picked.size}` : ""}`}
        </button>
      </div>
    </Modal>
  );
}

/** Full-screen image preview. */
export function ImageLightbox({ src, onClose }: { src: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="wa-lightbox" role="dialog" aria-modal="true" aria-label="Image preview" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="wa-lightbox-bar">
        <a className="btn btn-secondary btn-sm" href={src} download target="_blank" rel="noopener noreferrer">
          <Icon name="download" size={12} /> Download
        </a>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
          <Icon name="close" size={12} /> Close
        </button>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- full-size view of a chat attachment */}
      <img src={src} alt="Attachment" />
    </div>
  );
}

/** "Fill in the blanks" before sending a message with {{variables}} we couldn't fill automatically. */
export function VariablesPrompt({ text, known, missing, onClose, onSend }: { text: string; known: Record<string, string>; missing: string[]; onClose: () => void; onSend: (final: string) => void }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const filled = fillChatVariables(text, { ...known, ...answers });
  const ready = missing.every((m) => answers[m]?.trim());
  return (
    <Modal open onClose={onClose} title="Fill in message variables">
      <p className="wa-muted">Fill in before sending, so a raw {"{{…}}"} never reaches the customer.</p>
      {missing.map((m) => (
        <div className="field" key={m}>
          <label htmlFor={`wv_${m}`}>{`{{${m}}}`}</label>
          <input id={`wv_${m}`} value={answers[m] ?? ""} onChange={(e) => setAnswers((a) => ({ ...a, [m]: e.target.value }))} />
        </div>
      ))}
      <span className="wa-preview-label">Preview</span>
      <WaPhone small>
        <WaBubble direction="out" body={filled} />
      </WaPhone>
      <div className="wa-form-actions end">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn btn-gold" disabled={!ready} onClick={() => onSend(filled)}>
          <Icon name="send" size={13} /> Send
        </button>
      </div>
    </Modal>
  );
}

const LINK = /https?:\/\/[^\s<]+/g;

/**
 * Right-hand "Contact info" drawer: the contact card plus what a shared inbox
 * needs: labels, assignee, status, internal notes, shared media / docs /
 * links and starred messages.
 */
export function InfoPanel({
  conversation,
  messages,
  labels,
  meId,
  busy,
  onClose,
  onToggleLabel,
  onManageLabels,
  onAssign,
  onStatus,
  onAddNote,
  onDeleteNote,
  onJump,
  onOpenImage,
  onCopy,
}: {
  conversation: WaConversation;
  messages: WaMessage[];
  labels: WaLabel[];
  meId: string;
  busy: boolean;
  onClose: () => void;
  onToggleLabel: (name: string) => void;
  onManageLabels: () => void;
  onAssign: (to: "me" | "none") => void;
  onStatus: (status: WaConversationStatus) => void;
  onAddNote: (text: string) => void;
  onDeleteNote: (id: string) => void;
  onJump: (id: string) => void;
  onOpenImage: (src: string) => void;
  onCopy: () => void;
}) {
  const [tab, setTab] = useState<"media" | "docs" | "links">("media");
  const [note, setNote] = useState("");
  const c = conversation.contact;
  const notes = messages.filter((m) => m.kind === "note");
  const starred = messages.filter((m) => m.starred);
  const media = messages.filter((m) => (m.media_type === "image" || m.media_type === "video") && m.media_src);
  const docs = messages.filter((m) => m.media_type === "document" && m.media_src);
  const links = useMemo(() => messages.flatMap((m) => (m.kind === "note" ? [] : Array.from(m.body.matchAll(LINK), (x) => ({ id: m.id, url: x[0] })))), [messages]);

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

        <section>
          <h4>
            Internal notes <small>· team only</small>
          </h4>
          {notes.length === 0 ? (
            <p className="wa-muted">No notes yet.</p>
          ) : (
            <ul className="wa-notes">
              {notes.map((n) => (
                <li key={n.id}>
                  <p>{n.body}</p>
                  <small>
                    {n.senderName ?? "Team"} · {fmtWhen(n.created_at)}
                  </small>
                  <button type="button" className="icon-btn" disabled={busy} onClick={() => onDeleteNote(n.id)} title="Delete note" aria-label="Delete note">
                    <Icon name="trash" size={12} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="wa-inline-form">
            <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 2000))} placeholder="Add a note for your team…" aria-label="Add a note" />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy || !note.trim()}
              onClick={() => {
                onAddNote(note);
                setNote("");
              }}
            >
              Add
            </button>
          </div>
        </section>

        <section>
          <div className="wa-seg full">
            <button type="button" className={tab === "media" ? "on" : ""} onClick={() => setTab("media")}>
              Media ({media.length})
            </button>
            <button type="button" className={tab === "docs" ? "on" : ""} onClick={() => setTab("docs")}>
              Docs ({docs.length})
            </button>
            <button type="button" className={tab === "links" ? "on" : ""} onClick={() => setTab("links")}>
              Links ({links.length})
            </button>
          </div>
          {tab === "media" &&
            (media.length === 0 ? (
              <p className="wa-muted">Nothing shared yet.</p>
            ) : (
              <div className="wa-info-media">
                {media.map((m) =>
                  m.media_type === "image" ? (
                    <button key={m.id} type="button" onClick={() => onOpenImage(m.media_src!)} aria-label="Open photo">
                      {/* eslint-disable-next-line @next/next/no-img-element -- chat attachment thumbnail */}
                      <img src={m.media_src!} alt="" loading="lazy" />
                    </button>
                  ) : (
                    <button key={m.id} type="button" onClick={() => onJump(m.id)} aria-label="Go to video">
                      <Icon name="video" size={18} />
                    </button>
                  ),
                )}
              </div>
            ))}
          {tab === "docs" &&
            (docs.length === 0 ? (
              <p className="wa-muted">Nothing shared yet.</p>
            ) : (
              <ul className="wa-info-list">
                {docs.map((m) => (
                  <li key={m.id}>
                    <a href={m.media_src!} target="_blank" rel="noopener noreferrer">
                      <Icon name="agreement" size={13} /> {m.file_name || "Document"}
                    </a>
                  </li>
                ))}
              </ul>
            ))}
          {tab === "links" &&
            (links.length === 0 ? (
              <p className="wa-muted">Nothing shared yet.</p>
            ) : (
              <ul className="wa-info-list">
                {links.map((l, i) => (
                  <li key={`${l.id}-${i}`}>
                    <a href={l.url} target="_blank" rel="noopener noreferrer">
                      <Icon name="link" size={13} /> {l.url}
                    </a>
                  </li>
                ))}
              </ul>
            ))}
        </section>

        <section>
          <h4>Starred messages</h4>
          {starred.length === 0 ? (
            <p className="wa-muted">Star a message to keep it here.</p>
          ) : (
            <ul className="wa-info-list">
              {starred.map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => onJump(m.id)}>
                    <Icon name="star" size={12} />
                    <span>{m.body || "Attachment"}</span>
                    <small>{fmtTime(m.created_at)}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </aside>
  );
}
