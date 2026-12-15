"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { EmojiPicker } from "@/components/ui/EmojiPicker";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { createWaTemplate, deleteWaTemplate, syncWaTemplates, uploadWaMedia } from "@/lib/actions/whatsapp";
import { WA_LANGUAGES, WA_TEMPLATE_CATEGORIES, templateVariables, type WaButtonType, type WaHeaderType, type WaTemplate } from "@/lib/whatsapp/types";
import { WaBubble, WaPhone } from "@/components/whatsapp/WaBubble";
import { TEMPLATE_STATUS } from "@/components/whatsapp/status";
import { FieldSuggest } from "@/components/ui/FieldSuggest";
import {
  BUTTON_TEXT_MAX,
  MEDIA_META,
  emptyTemplateForm,
  fmtSize,
  newButton,
  previewButtons,
  serializeButtons,
  validateTemplateForm,
  type EditButton,
  type TemplateErrors,
  type TemplateForm,
} from "@/components/whatsapp/templateRules";

const HEADER_OPTIONS: { value: WaHeaderType; label: string; icon: IconName }[] = [
  { value: "none", label: "None", icon: "close" },
  { value: "text", label: "Text", icon: "pen" },
  { value: "image", label: "Image", icon: "image" },
  { value: "video", label: "Video", icon: "video" },
  { value: "document", label: "Document", icon: "agreement" },
];

const BUTTON_OPTIONS: { type: WaButtonType; label: string; hint: string; icon: IconName }[] = [
  { type: "quick_reply", label: "Custom", hint: "A reply the customer taps", icon: "reply" },
  { type: "url", label: "Visit website", hint: "Opens a link", icon: "external" },
  { type: "phone", label: "Call phone number", hint: "Starts a phone call", icon: "phone" },
  { type: "copy_code", label: "Copy offer code", hint: "Copies a coupon code", icon: "copy" },
];
const BUTTON_LIMIT: Record<WaButtonType, number> = { quick_reply: 10, url: 2, phone: 1, copy_code: 1 };
const LANGUAGE_OPTIONS = WA_LANGUAGES.map((l) => ({ value: l.value, label: l.label }));
const URL_TYPES = [
  { value: "static", label: "Same link for everyone" },
  { value: "dynamic", label: "Link ending changes per send" },
];

const FORMATS: { label: string; mark: string; glyph: string }[] = [
  { label: "Bold", mark: "*", glyph: "B" },
  { label: "Italic", mark: "_", glyph: "I" },
  { label: "Strikethrough", mark: "~", glyph: "S" },
  { label: "Monospace", mark: "```", glyph: "</>" },
];

const fill = (text: string, examples: string[]) => text.replace(/\{\{\s*(\d+)\s*\}\}/g, (whole, n: string) => examples[Number(n) - 1]?.trim() || whole);

function FieldError({ messages }: { messages: (string | null | undefined)[] }) {
  const list = messages.filter(Boolean);
  if (!list.length) return null;
  return <div className="wa-field-err">{list.join(" · ")}</div>;
}

export function TemplateEditor({
  businessName,
  onClose,
  onSaved,
  variant = "modal",
  initial,
}: {
  businessName: string;
  onClose: () => void;
  onSaved: (message: string) => void;
  /** "page" = full screen, like the email builder (AI Content Studio → Messaging). */
  variant?: "modal" | "page";
  /** Starting values: the name from the first step, or a template being copied. */
  initial?: Partial<TemplateForm>;
}) {
  const [form, setForm] = useState<TemplateForm>(() => ({ ...emptyTemplateForm, ...initial }));
  const [startedAs] = useState(() => JSON.stringify({ ...emptyTemplateForm, ...initial }));
  const dirty = JSON.stringify(form) !== startedAs;
  const [confirmLeave, confirmNode] = useConfirm();
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [saving, startSaving] = useTransition();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const errors: TemplateErrors = validateTemplateForm(form);
  const vars = templateVariables(form.body);
  const headerHasVar = form.headerType === "text" && /\{\{\s*1\s*\}\}/.test(form.headerText);
  const set = <K extends keyof TemplateForm>(key: K, value: TemplateForm[K]) => setForm((p) => ({ ...p, [key]: value }));
  const show = (list: string[]) => (tried ? list : []);

  // Wraps the selection (or inserts at the cursor) and keeps the caret in place.
  function editBody(before: string, after = before) {
    const el = bodyRef.current;
    const start = el?.selectionStart ?? form.body.length;
    const end = el?.selectionEnd ?? form.body.length;
    const next = form.body.slice(0, start) + before + form.body.slice(start, end) + after + form.body.slice(end);
    set("body", next.slice(0, 1024));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + before.length, end + before.length);
    });
  }

  async function pickSample(file: File | undefined) {
    if (!file || form.headerType === "none" || form.headerType === "text") return;
    const meta = MEDIA_META[form.headerType];
    setError("");
    if (!meta.accept.split(",").includes(file.type)) return setError(`Choose a ${meta.hint} file.`);
    if (file.size > meta.maxMb * 1024 * 1024) return setError(`That file is too large. The limit is ${meta.maxMb}MB.`);
    setUploading(true);
    const fd = new FormData();
    fd.set("file", file);
    const res = await uploadWaMedia(fd);
    setUploading(false);
    if (res.error || !res.url) return setError(res.error ?? "The file could not be uploaded.");
    set("headerSample", { url: res.url, name: res.name ?? file.name, size: res.size ?? file.size });
  }

  function setButton(i: number, patch: Partial<EditButton>) {
    setForm((p) => ({ ...p, buttons: p.buttons.map((b, n) => (n === i ? { ...b, ...patch } : b)) }));
  }

  function submit() {
    setTried(true);
    setError("");
    if (errors.blocking.length) return setError(errors.blocking[0]);
    startSaving(async () => {
      const res = await createWaTemplate({
        name: form.name.trim(),
        category: form.category,
        language: form.language,
        headerType: form.headerType,
        headerText: form.headerType === "text" ? form.headerText.trim() : "",
        headerExample: headerHasVar ? form.headerExample.trim() : "",
        headerMediaUrl: form.headerSample?.url ?? "",
        headerMediaName: form.headerSample?.name ?? "",
        body: form.body.trim(),
        examples: form.examples.slice(0, vars.length).map((v) => (v || "").trim()),
        footer: form.footer.trim(),
        buttons: serializeButtons(form.buttons),
      });
      if (res?.error) setError(res.error);
      else onSaved(res?.success ?? "Template saved.");
    });
  }

  const body = (
    <>
          <div className="wa-editor-form">
            <div className="field">
              <label htmlFor="wt_name">{variant === "page" ? "Message name" : "Template name"}</label>
              <input id="wt_name" type="text" value={form.name} onChange={(e) => set("name", e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 60))} placeholder="e.g. diwali_offer_v1" />
              <div className="hint">Lowercase letters, numbers, and underscores only. Not shown to customers.</div>
              <FieldError messages={[tried ? errors.name : null]} />
            </div>

            <div className="field">
              <label>Category</label>
              <div className="wa-tiles two">
                {WA_TEMPLATE_CATEGORIES.map((c) => (
                  <button key={c.value} type="button" className={`wa-tile${form.category === c.value ? " on" : ""}`} onClick={() => set("category", c.value)}>
                    <b>{c.label}</b>
                    <small>{c.desc}</small>
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label>Language</label>
              <CustomSelect value={form.language} onChange={(v) => set("language", v)} options={LANGUAGE_OPTIONS} ariaLabel="Language" />
            </div>

            <div className="field">
              <label>
                Header <span className="wa-optional">(optional)</span>
              </label>
              <div className="wa-tiles five">
                {HEADER_OPTIONS.map((h) => (
                  <button key={h.value} type="button" className={`wa-tile center${form.headerType === h.value ? " on" : ""}`} onClick={() => setForm((p) => ({ ...p, headerType: h.value, headerSample: null }))}>
                    <Icon name={h.icon} size={15} />
                    <b>{h.label}</b>
                  </button>
                ))}
              </div>
              {form.headerType === "text" && (
                <>
                  <div className="wa-counted">
                    <input value={form.headerText} onChange={(e) => set("headerText", e.target.value.slice(0, 60))} placeholder="Add a short line of text to the header of your message" />
                    <span>{form.headerText.length}/60</span>
                  </div>
                  {!headerHasVar && (
                    <button type="button" className="wa-link-btn" onClick={() => set("headerText", `${form.headerText}{{1}}`.slice(0, 60))}>
                      <Icon name="plus" size={11} /> Add variable
                    </button>
                  )}
                </>
              )}
              {(form.headerType === "image" || form.headerType === "video" || form.headerType === "document") &&
                (form.headerSample ? (
                  <div className="wa-sample">
                    <Icon name={form.headerType === "image" ? "image" : form.headerType === "video" ? "video" : "agreement"} size={16} />
                    <span>
                      <b>{form.headerSample.name}</b>
                      <small>{fmtSize(form.headerSample.size)}</small>
                    </span>
                    <button type="button" className="icon-btn" onClick={() => set("headerSample", null)} aria-label="Remove sample" title="Remove sample">
                      <Icon name="close" size={14} />
                    </button>
                  </div>
                ) : (
                  <label className={`wa-drop${uploading ? " busy" : ""}`}>
                    <Icon name="upload" size={18} />
                    <b>{uploading ? "Uploading…" : `Upload a sample ${MEDIA_META[form.headerType].label.toLowerCase()}`}</b>
                    <small>
                      {MEDIA_META[form.headerType].hint} · up to {MEDIA_META[form.headerType].maxMb}MB. WhatsApp reviews it with the template; you can send a different file with each campaign.
                    </small>
                    <input type="file" hidden accept={MEDIA_META[form.headerType].accept} disabled={uploading} onChange={(e) => void pickSample(e.target.files?.[0])} />
                  </label>
                ))}
              <FieldError messages={show(errors.header)} />
            </div>

            <div className="field">
              <label htmlFor="wt_body">Body</label>
              <div className="wa-body-box">
                <textarea id="wt_body" ref={bodyRef} rows={6} value={form.body} onChange={(e) => set("body", e.target.value.slice(0, 1024))} placeholder="Hi {{1}}, …" />
                <FieldSuggest kind="wa_template" />
                <div className="wa-body-tools">
                  {FORMATS.map((f) => (
                    <button key={f.label} type="button" className="wa-tool" title={f.label} aria-label={f.label} onClick={() => editBody(f.mark)}>
                      {f.glyph}
                    </button>
                  ))}
                  <EmojiPicker onPick={(emoji) => editBody(emoji, "")} />
                  <button type="button" className="wa-link-btn" onClick={() => editBody(`{{${vars.length + 1}}}`, "")}>
                    <Icon name="plus" size={11} /> Add variable
                  </button>
                  <span className="wa-count">{form.body.length}/1024</span>
                </div>
              </div>
              <FieldError messages={show(errors.body)} />
            </div>

            {(vars.length > 0 || headerHasVar) && (
              <div className="wa-samples">
                <b>Variable samples</b>
                <p className="wa-muted">WhatsApp needs an example of what each variable could say. Customers never see these.</p>
                {headerHasVar && (
                  <div className="wa-sample-row">
                    <span>Header {"{{1}}"}</span>
                    <input value={form.headerExample} onChange={(e) => set("headerExample", e.target.value.slice(0, 60))} placeholder="e.g. Diwali Sale" />
                    <FieldError messages={[tried ? errors.headerSample : null]} />
                  </div>
                )}
                {vars.map((v, i) => (
                  <div className="wa-sample-row" key={v}>
                    <span>Body {`{{${v}}}`}</span>
                    <input
                      value={form.examples[i] ?? ""}
                      onChange={(e) => setForm((p) => ({ ...p, examples: Object.assign([...p.examples], { [i]: e.target.value.slice(0, 60) }) }))}
                      placeholder={i === 0 ? "e.g. Aditi" : "e.g. 25%"}
                    />
                    <FieldError messages={[tried ? errors.samples[i] : null]} />
                  </div>
                ))}
              </div>
            )}

            <div className="field">
              <label htmlFor="wt_footer">
                Footer <span className="wa-optional">(optional)</span>
              </label>
              <div className="wa-counted">
                <input id="wt_footer" value={form.footer} onChange={(e) => set("footer", e.target.value.slice(0, 60))} placeholder="e.g. Reply STOP to unsubscribe" />
                <span>{form.footer.length}/60</span>
              </div>
              <FieldError messages={[tried ? errors.footer : null]} />
            </div>

            <div className="field">
              <div className="wa-buttons-head">
                <label>
                  Buttons <span className="wa-optional">(optional)</span>
                </label>
                <div className="wa-menu-wrap">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAddOpen((v) => !v)} disabled={form.buttons.length >= 10}>
                    <Icon name="plus" size={12} /> Add button <Icon name="chevronDown" size={12} />
                  </button>
                  {addOpen && (
                    <div className="wa-menu wide">
                      {BUTTON_OPTIONS.map((o) => {
                        const full = form.buttons.filter((b) => b.type === o.type).length >= BUTTON_LIMIT[o.type];
                        return (
                          <button
                            key={o.type}
                            type="button"
                            disabled={full}
                            onClick={() => {
                              setForm((p) => ({ ...p, buttons: [...p.buttons, newButton(o.type)] }));
                              setAddOpen(false);
                            }}
                          >
                            <Icon name={o.icon} size={14} />
                            <span>
                              <b>{o.label}</b>
                              <small>{full ? "Limit reached" : o.hint}</small>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
              <FieldError messages={show(errors.buttonsGeneral)} />
              {form.buttons.map((b, i) => {
                const meta = BUTTON_OPTIONS.find((o) => o.type === b.type)!;
                return (
                  <div className="wa-button-card" key={i}>
                    <div className="wa-button-card-head">
                      <span>
                        <Icon name={meta.icon} size={13} /> {meta.label}
                      </span>
                      <button type="button" className="icon-btn" onClick={() => setForm((p) => ({ ...p, buttons: p.buttons.filter((_, n) => n !== i) }))} aria-label="Remove button" title="Remove button">
                        <Icon name="trash" size={13} />
                      </button>
                    </div>
                    {b.type === "copy_code" ? (
                      <>
                        <input value={b.code} onChange={(e) => setButton(i, { code: e.target.value.replace(/[^A-Za-z0-9]/g, "").slice(0, 15) })} placeholder="Sample offer code, e.g. DIWALI25" />
                        <div className="hint">WhatsApp sets this button&apos;s text. You give the real code with each campaign.</div>
                      </>
                    ) : (
                      <div className="wa-counted">
                        <input value={b.text} onChange={(e) => setButton(i, { text: e.target.value.slice(0, BUTTON_TEXT_MAX) })} placeholder="Button text" />
                        <span>
                          {b.text.length}/{BUTTON_TEXT_MAX}
                        </span>
                      </div>
                    )}
                    {b.type === "url" && (
                      <>
                        <div className="wa-row-2">
                          <CustomSelect value={b.urlType} onChange={(v) => setButton(i, { urlType: v as "static" | "dynamic" })} options={URL_TYPES} ariaLabel="Link type" />
                          <input type="url" value={b.url} onChange={(e) => setButton(i, { url: e.target.value.trim() })} placeholder="https://www.example.com" inputMode="url" />
                        </div>
                        {b.urlType === "dynamic" ? (
                          <input value={b.example} onChange={(e) => setButton(i, { example: e.target.value.trim() })} placeholder="Full sample link, e.g. https://www.example.com/offer/abc" inputMode="url" />
                        ) : (
                          <label className="wa-consent">
                            <input type="checkbox" checked={b.tracked} onChange={(e) => setButton(i, { tracked: e.target.checked })} />
                            <span>
                              <b>Track who clicks</b> · Recommended. The button opens through BrandGills first, so campaign insights show exactly who clicked, then goes straight to your link.
                            </span>
                          </label>
                        )}
                      </>
                    )}
                    {b.type === "phone" && <input value={b.phone} onChange={(e) => setButton(i, { phone: e.target.value.replace(/[^\d+ ]/g, "").slice(0, 20) })} placeholder="Phone number with country code, e.g. +91 98765 43210" inputMode="tel" />}
                    <FieldError messages={tried ? (errors.buttons[i] ?? []) : []} />
                  </div>
                );
              })}
            </div>
          </div>

          <aside className="wa-editor-preview">
            <span className="wa-preview-label">Message preview</span>
            <WaPhone title={businessName}>
              <WaBubble
                direction="in"
                headerType={form.headerType}
                header={form.headerType === "text" ? fill(form.headerText, [form.headerExample]) : null}
                headerMedia={form.headerType === "image" ? form.headerSample?.url : null}
                body={fill(form.body, form.examples) || "Your message appears here as you type."}
                footer={form.footer}
                buttons={previewButtons(form.buttons)}
                time="10:00 am"
              />
            </WaPhone>
          </aside>
    </>
  );

  if (variant === "page") {
    const back = async () => {
      if (dirty && !(await confirmLeave({ title: "Leave without submitting?", message: "This message isn't saved yet. If you leave now, your changes are lost.", confirmLabel: "Leave", tone: "danger" }))) return;
      onClose();
    };
    return (
      <div className="msg-ed">
        <header className="msg-ed-top">
          <button type="button" className="msg-ed-back" onClick={back} disabled={saving}>
            <Icon name="arrowRight" size={15} className="msg-ed-flip" />
            Back
          </button>
          <span className="msg-ed-sep" aria-hidden />
          <label className="msg-ed-name" htmlFor="wt_name">
            <small>Message:</small>
            <b>{form.name || "untitled"}</b>
            <Icon name="pen" size={13} />
          </label>
          <span className={`msg-ed-state${dirty ? " on" : ""}`}>
            <i />
            {dirty ? "Unsaved changes" : "New"}
          </span>
          <span className="msg-ed-sp" />
          {error && (
            <span className="msg-ed-err" role="alert">
              {error}
            </span>
          )}
          <button type="button" className="msg-ed-save" onClick={submit} disabled={saving || uploading}>
            <Icon name="send" size={14} />
            {saving ? "Submitting…" : "Submit for review"}
          </button>
        </header>
        <p className="msg-ed-note">
          <Icon name="info" size={13} />
          WhatsApp reviews every message before it can be sent, usually within a few hours. Approved messages can&apos;t be changed, so check the preview first.
        </p>
        <div className="msg-ed-main wa-editor">{body}</div>
        {confirmNode}
      </div>
    );
  }

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal wa-modal-xl" role="dialog" aria-modal="true" aria-label="Create template">
        <div className="modal-header">
          <div>
            <h3>Create Template</h3>
            <p className="wa-muted">Submitted for review by WhatsApp. It&apos;s usually approved within a few hours.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="modal-body wa-editor">{body}</div>

        <div className="modal-footer">
          {error && <span className="wa-footer-err">{error}</span>}
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-gold" onClick={submit} disabled={saving || uploading}>
            {saving ? "Submitting…" : "Submit for review"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function WaTemplates({ templates, live, businessName }: { templates: WaTemplate[]; live: boolean; businessName: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, startBusy] = useTransition();
  const [confirm, confirmNode] = useConfirm();

  const flash = (res: { error?: string; success?: string } | undefined) => {
    if (res?.error) setNotice({ ok: false, text: res.error });
    else if (res?.success) setNotice({ ok: true, text: res.success });
    router.refresh();
  };

  async function remove(t: WaTemplate) {
    if (!(await confirm({ title: "Delete template", message: `Delete template "${t.name}"? This cannot be undone.`, confirmLabel: "Delete", tone: "danger" }))) return;
    startBusy(async () => flash(await deleteWaTemplate(t.id)));
  }

  return (
    <div className="wa-page">
      {confirmNode}
      <div className="wa-toolbar">
        <div>
          <h2>Message Templates</h2>
          <p className="wa-muted">Pre-approved messages usable in campaigns, or to follow up outside the 24-hour window</p>
        </div>
        <div className="wa-toolbar-actions">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => startBusy(async () => flash(await syncWaTemplates()))} title="Check for new review results">
            <Icon name="refresh" size={13} /> {busy ? "Syncing…" : "Sync status"}
          </button>
          <button type="button" className="btn btn-gold" onClick={() => setOpen(true)}>
            <Icon name="plus" size={13} /> Create Template
          </button>
        </div>
      </div>

      {notice && <div className={`wa-notice ${notice.ok ? "ok" : "err"}`}>{notice.text}</div>}
      {!live && <p className="wa-muted wa-small">Test mode: templates are approved instantly. With the live line, WhatsApp reviews each one first.</p>}

      {templates.length === 0 ? (
        <div className="wa-card wa-need">
          <Icon name="agreement" size={32} />
          <b>No templates yet</b>
          <p className="wa-muted">Create one to run a campaign, or to follow up with customers whose 24-hour reply window has closed.</p>
        </div>
      ) : (
        <div className="wa-template-grid">
          {templates.map((t) => {
            const st = TEMPLATE_STATUS[t.status];
            const vars = templateVariables(t.body).length;
            return (
              <article className="wa-card wa-template" key={t.id}>
                <div className="wa-card-head">
                  <b>{t.name}</b>
                  <span className={`badge badge-${st.tone}`}>{st.label}</span>
                  <button type="button" className="icon-btn" disabled={busy} onClick={() => void remove(t)} aria-label={`Delete ${t.name}`} title="Delete template">
                    <Icon name="trash" size={13} />
                  </button>
                </div>
                <WaPhone small>
                  <WaBubble direction="in" headerType={t.header_type} header={t.header_text} headerMedia={t.header_media_url} body={t.body} footer={t.footer} buttons={t.buttons} />
                </WaPhone>
                {t.status === "rejected" && t.rejection_reason && <p className="wa-reject">{t.rejection_reason}</p>}
                <div className="wa-template-meta">
                  <span className="wa-pill gold">{WA_TEMPLATE_CATEGORIES.find((c) => c.value === t.category)?.label ?? t.category}</span>
                  <span className="wa-pill">{WA_LANGUAGES.find((l) => l.value === t.language)?.label ?? t.language}</span>
                  {vars > 0 && (
                    <span className="wa-pill">
                      {vars} variable{vars > 1 ? "s" : ""}
                    </span>
                  )}
                  {t.status === "approved" && (
                    <Link href={`/brand/marketing/whatsapp/campaigns/new?template=${t.id}`} className="wa-link-btn">
                      Use in a campaign <Icon name="arrowRight" size={11} />
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {open && (
        <TemplateEditor
          businessName={businessName}
          onClose={() => setOpen(false)}
          onSaved={(text) => {
            setOpen(false);
            setNotice({ ok: true, text });
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
