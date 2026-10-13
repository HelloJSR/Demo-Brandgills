"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { DatePicker } from "@/components/ui/DatePicker";
import { Modal } from "@/components/ui/Modal";
import { createWaCampaign, type WaTemplateChoice } from "@/lib/actions/whatsapp";
import {
  CONTACT_NAME,
  WA_FREQUENCY_CAPS,
  dynamicButtons,
  formatPhone,
  headerNeedsValue,
  renderTemplate,
  resolveVariable,
  templateVariables,
  type WaContact,
  type WaTemplate,
} from "@/lib/whatsapp/types";
import { WaBubble, WaPhone } from "@/components/whatsapp/WaBubble";

const BASE = "/brand/marketing/whatsapp/campaigns";
const STEPS = ["Details", "Audience", "Template", "Schedule", "Review"];
const NO_TAG = "__no_tag__";

interface Values {
  variables: Record<string, string>;
  headerValue: string;
  buttonValues: string[];
}
const emptyValues = (t: WaTemplate | undefined): Values => ({
  // The first variable is almost always the person's name.
  variables: Object.fromEntries(templateVariables(t?.body ?? "").map((v, i) => [v, i === 0 ? CONTACT_NAME : ""])),
  headerValue: "",
  buttonValues: [],
});

/** What's still missing before this template can be sent ("" when ready). */
function templateError(t: WaTemplate | undefined, v: Values): string {
  if (!t) return "Select an approved template";
  if (templateVariables(t.body).some((key) => !String(v.variables[key] ?? "").trim())) return `Fill in a value for every variable in "${t.name}", or switch it to "Contact's Name"`;
  if (headerNeedsValue(t) && t.header_type === "text" && !v.headerValue.trim()) return `Fill in the header text for "${t.name}"`;
  if (headerNeedsValue(t) && t.header_type !== "text" && !v.headerValue.trim() && !t.header_media_url) return `Provide a public ${t.header_type} link for the header of "${t.name}"`;
  const dyn = dynamicButtons(t.buttons);
  if (dyn.some((_, i) => !String(v.buttonValues[i] ?? "").trim())) return `Fill in the button value${dyn.length > 1 ? "s" : ""} for "${t.name}"`;
  return "";
}

/** Header value, variables and button values for one template (the main one, or template B in an A/B test). */
function VariableFields({ template, values, onChange }: { template: WaTemplate | undefined; values: Values; onChange: (next: Values) => void }) {
  if (!template) return null;
  const names = templateVariables(template.body);
  const dyn = dynamicButtons(template.buttons);
  const tracked = template.buttons.filter((b) => b.tracked);
  const media = template.header_type !== "text" && template.header_type !== "none";
  return (
    <div className="wa-var-fields">
      {headerNeedsValue(template) && (
        <div className="field">
          <label>{media ? `Header ${template.header_type} link` : "Header text"}</label>
          <input
            value={values.headerValue}
            onChange={(e) => onChange({ ...values, headerValue: e.target.value })}
            placeholder={media ? `Public https:// link to the ${template.header_type}${template.header_media_url ? " (leave empty to use the sample)" : ""}` : (template.header_text ?? "Header text")}
          />
          {media && <div className="hint">This template&apos;s header needs a {template.header_type} on every send. Provide a public link, or leave it empty to send the sample file.</div>}
        </div>
      )}
      {names.length > 0 && (
        <div className="field">
          <label>Fill Variables</label>
          {names.map((name) => {
            const personal = values.variables[name] === CONTACT_NAME;
            return (
              <div className="wa-var-row" key={name}>
                <code>{`{{${name}}}`}</code>
                <select value={personal ? "name" : "custom"} onChange={(e) => onChange({ ...values, variables: { ...values.variables, [name]: e.target.value === "name" ? CONTACT_NAME : "" } })} aria-label={`Value for variable ${name}`}>
                  <option value="name">Contact&apos;s Name</option>
                  <option value="custom">Same for everyone</option>
                </select>
                {!personal && <input value={values.variables[name] ?? ""} onChange={(e) => onChange({ ...values, variables: { ...values.variables, [name]: e.target.value } })} placeholder="Value sent to every recipient" />}
              </div>
            );
          })}
        </div>
      )}
      {dyn.length > 0 && (
        <div className="field">
          <label>Button values</label>
          {dyn.map(({ button }, i) => (
            <input
              key={i}
              value={values.buttonValues[i] ?? ""}
              onChange={(e) => onChange({ ...values, buttonValues: Object.assign([...values.buttonValues], { [i]: e.target.value }) })}
              placeholder={button.type === "copy_code" ? 'Offer code for the "Copy offer code" button' : `Link ending for "${button.text || "Website"}" (added after ${button.value ?? ""})`}
            />
          ))}
        </div>
      )}
      {tracked.map((b, i) => (
        <span className="wa-tracked-note" key={i}>
          <Icon name="check" size={11} /> Who opens “{b.text}” is tracked per person
        </span>
      ))}
    </div>
  );
}

export interface WizardPreset {
  /** e.g. "Not read — from Diwali offer" */
  label: string;
  contactIds: string[];
}

export function WaCampaignWizard({
  contacts,
  templates,
  presetTemplate,
  preset,
  businessName,
  live,
}: {
  contacts: WaContact[];
  /** Approved templates only. */
  templates: WaTemplate[];
  presetTemplate: string | null;
  /** A follow-up from a campaign's recipients view arrives with its audience. */
  preset: WizardPreset | null;
  businessName: string;
  live: boolean;
}) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [saving, startSaving] = useTransition();

  const [name, setName] = useState(preset ? `Follow-up: ${preset.label}`.slice(0, 90) : "");
  const [description, setDescription] = useState("");

  const [everyone, setEveryone] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [viewOpen, setViewOpen] = useState(false);

  const firstTemplate = templates.find((t) => t.id === presetTemplate);
  const [templateId, setTemplateId] = useState(firstTemplate?.id ?? "");
  const [values, setValues] = useState<Values>(() => emptyValues(firstTemplate));
  const [abOn, setAbOn] = useState(false);
  const [templateBId, setTemplateBId] = useState("");
  const [valuesB, setValuesB] = useState<Values>(() => emptyValues(undefined));

  const [sendMode, setSendMode] = useState<"now" | "scheduled">("now");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("10:00");
  const [cap, setCap] = useState(0);

  const template = templates.find((t) => t.id === templateId);
  const templateB = templates.find((t) => t.id === templateBId);

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of contacts) for (const t of c.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    return Array.from(counts, ([tag, count]) => ({ tag, count })).sort((a, b) => a.tag.localeCompare(b.tag));
  }, [contacts]);
  const untagged = contacts.filter((c) => c.tags.length === 0).length;

  // Everyone the filters match; people who opted out are never targeted.
  const matched = useMemo(() => {
    if (preset) {
      const wanted = new Set(preset.contactIds);
      return contacts.filter((c) => wanted.has(c.id));
    }
    if (everyone) return contacts;
    if (!tags.length) return [];
    const lower = tags.map((t) => t.toLowerCase());
    return contacts.filter((c) => (lower.includes(NO_TAG) && c.tags.length === 0) || c.tags.some((t) => lower.includes(t.toLowerCase())));
  }, [contacts, preset, everyone, tags]);
  const candidates = matched.filter((c) => c.opted_in);
  const optedOut = matched.length - candidates.length;
  const selected = candidates.filter((c) => !excluded.has(c.id));
  const hasFilter = !!preset || everyone || tags.length > 0;

  const audienceLabel = preset ? preset.label : everyone ? "All contacts" : tags.map((t) => (t === NO_TAG ? "No tag" : t)).join(", ");
  const scheduledAt = sendMode === "scheduled" && date && time ? new Date(`${date}T${time}`) : null;
  const today = new Date().toLocaleDateString("en-CA");

  function toggleTag(tag: string) {
    setEveryone(false);
    setTags((list) => (list.includes(tag) ? list.filter((t) => t !== tag) : [...list, tag]));
  }
  function toggleExcluded(id: string) {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function next() {
    if (step === 0 && !name.trim()) return setError("Campaign name is required");
    if (step === 1 && selected.length === 0) return setError("Select an audience with at least one contact");
    if (step === 2) {
      const errA = templateError(template, values);
      if (errA) return setError(errA);
      if (abOn) {
        if (!templateB) return setError("Pick template B for the A/B test");
        if (selected.length < 2) return setError("An A/B test needs at least 2 recipients");
        const errB = templateError(templateB, valuesB);
        if (errB) return setError(errB);
      }
    }
    if (step === 3 && sendMode === "scheduled") {
      if (!scheduledAt || Number.isNaN(scheduledAt.getTime())) return setError("Pick a date and time");
      if (scheduledAt.getTime() < new Date().getTime() + 60_000) return setError("Pick a time in the future");
    }
    setError("");
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  function launch() {
    if (!template) return;
    setError("");
    const choice = (t: WaTemplate, v: Values): WaTemplateChoice => ({ templateId: t.id, variables: v.variables, headerValue: v.headerValue.trim(), buttonValues: v.buttonValues.map((b) => (b ?? "").trim()) });
    startSaving(async () => {
      const res = await createWaCampaign({
        name: name.trim(),
        description: description.trim(),
        contactIds: selected.map((c) => c.id),
        audienceLabel,
        template: choice(template, values),
        templateB: abOn && templateB ? choice(templateB, valuesB) : null,
        sendMode,
        scheduledAt: scheduledAt ? scheduledAt.toISOString() : null,
        frequencyCapHours: cap,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      });
      if (res.id) router.push(`${BASE}/${res.id}`);
      else setError(res.error ?? "Could not create the campaign.");
    });
  }

  const sample = selected[0] ?? { name: "Aditi", phone: "919876543210" };
  const preview = (t: WaTemplate, v: Values) => (
    <WaBubble
      direction="in"
      headerType={t.header_type}
      header={t.header_type === "text" ? resolveVariable((t.header_text ?? "").replace(/\{\{\s*1\s*\}\}/, v.headerValue || "{{1}}"), sample) : null}
      headerMedia={t.header_type === "image" ? v.headerValue || t.header_media_url : null}
      body={renderTemplate(t.body, v.variables, sample)}
      footer={t.footer}
      buttons={t.buttons}
      time="10:00 am"
    />
  );

  return (
    <div className="wa-page wa-wizard">
      <Link href={BASE} className="wa-back-link">
        <Icon name="chevronLeft" size={14} /> Back to Campaigns
      </Link>

      <ol className="wa-stepper">
        {STEPS.map((s, i) => (
          <li key={s} className={i < step ? "done" : i === step ? "on" : ""}>
            <span>{i < step ? <Icon name="check" size={12} /> : i + 1}</span>
            <b>{s}</b>
          </li>
        ))}
      </ol>

      {error && <div className="wa-notice err">{error}</div>}

      <section className="wa-card wa-wizard-card">
        {step === 0 && (
          <>
            <h2>Campaign Details</h2>
            <p className="wa-muted">Give your campaign a name.</p>
            <div className="field">
              <label htmlFor="wc_name">
                Campaign Name <span className="req">*</span>
              </label>
              <input id="wc_name" value={name} onChange={(e) => setName(e.target.value.slice(0, 90))} placeholder="e.g. Diwali week offer" autoFocus />
            </div>
            <div className="field">
              <label htmlFor="wc_desc">Description</label>
              <input id="wc_desc" value={description} onChange={(e) => setDescription(e.target.value.slice(0, 300))} placeholder="What is this campaign for? (optional)" />
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <h2>Select Audience</h2>
            <p className="wa-muted">Choose who receives this campaign from your contacts.</p>
            <div className="wa-audience">
              <div>
                {preset ? (
                  <div className="wa-preset">
                    <b>
                      <Icon name="users" size={14} /> Follow-up audience
                    </b>
                    <p>{preset.label}</p>
                    <p className="wa-muted">These people came from the campaign&apos;s recipients list. Use “View Selected” to remove anyone before sending.</p>
                  </div>
                ) : contacts.length === 0 ? (
                  <div className="wa-preset">
                    <b>No contacts yet</b>
                    <p className="wa-muted">Add the people you want to message first.</p>
                    <Link href="/brand/marketing/whatsapp/contacts" className="btn btn-gold btn-sm">
                      <Icon name="plus" size={12} /> Add contacts
                    </Link>
                  </div>
                ) : (
                  <>
                    <div className="wa-filter-group">
                      <span>Contacts</span>
                      <div>
                        <button
                          type="button"
                          className={`wa-pill-btn${everyone ? " on" : ""}`}
                          onClick={() => {
                            setEveryone((v) => !v);
                            setTags([]);
                          }}
                        >
                          All contacts ({contacts.length})
                        </button>
                      </div>
                    </div>
                    <div className="wa-filter-group">
                      <span>Tags</span>
                      {tagCounts.length === 0 && untagged === 0 ? (
                        <p className="wa-muted">No tags yet. Add tags from the Contacts page to target a group.</p>
                      ) : (
                        <div>
                          {tagCounts.map((t) => (
                            <button key={t.tag} type="button" className={`wa-pill-btn${tags.includes(t.tag) ? " on" : ""}`} onClick={() => toggleTag(t.tag)}>
                              {t.tag} ({t.count})
                            </button>
                          ))}
                          {untagged > 0 && (
                            <button type="button" className={`wa-pill-btn${tags.includes(NO_TAG) ? " on" : ""}`} onClick={() => toggleTag(NO_TAG)}>
                              No Tag ({untagged})
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    {!hasFilter && <p className="wa-muted">Select All contacts or at least one tag to build the audience. Nothing is targeted until you choose. Several tags combine: anyone with any of them is included.</p>}
                  </>
                )}
              </div>
              <aside className="wa-recipient-preview">
                <span>Recipient Preview</span>
                <b>{selected.length}</b>
                <small>{candidates.length !== selected.length ? `of ${candidates.length} matched, ${candidates.length - selected.length} removed` : "recipients"}</small>
                {optedOut > 0 && <em title="They tapped a stop button or sent STOP">{optedOut} opted out: excluded automatically</em>}
                {candidates.length > 0 && (
                  <>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setViewOpen(true)}>
                      <Icon name="eye" size={12} /> View Selected
                    </button>
                    <label className="wa-consent">
                      <input type="checkbox" checked={excluded.size === 0} onChange={(e) => setExcluded(e.target.checked ? new Set() : new Set(candidates.map((c) => c.id)))} />
                      <span>Select All</span>
                    </label>
                  </>
                )}
              </aside>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h2>Select Template</h2>
            <p className="wa-muted">Only approved templates can be used. Create or edit them in the Templates tab.</p>
            {templates.length === 0 ? (
              <div className="wa-preset">
                <b>No approved templates yet</b>
                <p className="wa-muted">Create one from the Templates tab and wait for approval.</p>
                <Link href="/brand/marketing/whatsapp/templates" className="btn btn-gold btn-sm">
                  <Icon name="plus" size={12} /> Create a template
                </Link>
              </div>
            ) : (
              <div className="wa-template-pick">
                {templates.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`wa-tile${templateId === t.id ? " on" : ""}`}
                    onClick={() => {
                      setTemplateId(t.id);
                      setValues(emptyValues(t));
                      if (templateBId === t.id) setTemplateBId("");
                    }}
                  >
                    <span className="wa-tile-top">
                      <b>{t.name}</b>
                      <span className="badge badge-success">Approved</span>
                    </span>
                    {t.header_type !== "none" && <em>{t.header_type} header</em>}
                    <small>{t.body}</small>
                  </button>
                ))}
              </div>
            )}
            <VariableFields template={template} values={values} onChange={setValues} />
            {template && templates.length > 1 && (
              <div className="wa-ab">
                <label className="wa-consent">
                  <input type="checkbox" checked={abOn} onChange={(e) => setAbOn(e.target.checked)} />
                  <span>
                    <b>A/B test with a second template</b>
                    <br />
                    Half the audience (picked at random) gets template A, half gets template B. Then compare read and click rates.
                  </span>
                </label>
                {abOn && (
                  <>
                    <div className="field">
                      <label htmlFor="wc_b">Template B</label>
                      <select
                        id="wc_b"
                        value={templateBId}
                        onChange={(e) => {
                          setTemplateBId(e.target.value);
                          setValuesB(emptyValues(templates.find((t) => t.id === e.target.value)));
                        }}
                      >
                        <option value="">Choose a different approved template…</option>
                        {templates
                          .filter((t) => t.id !== templateId)
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                      </select>
                    </div>
                    <VariableFields template={templateB} values={valuesB} onChange={setValuesB} />
                  </>
                )}
              </div>
            )}
          </>
        )}

        {step === 3 && (
          <>
            <h2>Schedule</h2>
            <p className="wa-muted">Send right away or pick a time.</p>
            <div className="wa-tiles two">
              <button type="button" className={`wa-tile${sendMode === "now" ? " on" : ""}`} onClick={() => setSendMode("now")}>
                <b>Send Now</b>
                <small>Starts as soon as you launch</small>
              </button>
              <button type="button" className={`wa-tile${sendMode === "scheduled" ? " on" : ""}`} onClick={() => setSendMode("scheduled")}>
                <b>Schedule for Later</b>
                <small>Pick a date and time</small>
              </button>
            </div>
            {sendMode === "scheduled" && (
              <div className="wa-row-2">
                <div className="field">
                  <label htmlFor="wc_date">Date</label>
                  <DatePicker id="wc_date" name="schedule_date" value={date} onChange={setDate} min={today} placeholder="Pick a date" />
                </div>
                <div className="field">
                  <label htmlFor="wc_time">Time</label>
                  <select id="wc_time" value={time} onChange={(e) => setTime(e.target.value)}>
                    {Array.from({ length: 96 }, (_, i) => {
                      const h = Math.floor(i / 4);
                      const m = (i % 4) * 15;
                      const value = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
                      return (
                        <option key={value} value={value}>
                          {h % 12 || 12}:{String(m).padStart(2, "0")} {h < 12 ? "am" : "pm"}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>
            )}
            <div className="field">
              <label>Frequency cap</label>
              <p className="wa-muted">Skip people who already got a campaign recently. Too many marketing messages make WhatsApp block delivery, and people report spam.</p>
              <div className="wa-tiles four">
                {WA_FREQUENCY_CAPS.map((f) => (
                  <button key={f.value} type="button" className={`wa-tile${cap === f.value ? " on" : ""}`} onClick={() => setCap(f.value)}>
                    <b>{f.label}</b>
                    <small>{f.hint}</small>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {step === 4 && template && (
          <>
            <h2>Review &amp; Launch</h2>
            <p className="wa-muted">Check everything before it goes out. Messages already sent can&apos;t be recalled.</p>
            <div className="wa-review">
              <dl className="wa-facts">
                <div>
                  <dt>Campaign</dt>
                  <dd>{name}</dd>
                </div>
                <div>
                  <dt>Audience</dt>
                  <dd>
                    {selected.length} recipient{selected.length === 1 ? "" : "s"} · {audienceLabel}
                  </dd>
                </div>
                <div>
                  <dt>Template</dt>
                  <dd>{abOn && templateB ? `A: ${template.name} · B: ${templateB.name}` : template.name}</dd>
                </div>
                <div>
                  <dt>When</dt>
                  <dd>{scheduledAt ? scheduledAt.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) : "Right away"}</dd>
                </div>
                <div>
                  <dt>Frequency cap</dt>
                  <dd>{WA_FREQUENCY_CAPS.find((f) => f.value === cap)?.label}</dd>
                </div>
              </dl>
              <div className="wa-review-preview">
                <span className="wa-preview-label">Message Preview{abOn && templateB ? " · A" : ""}</span>
                <WaPhone title={businessName}>{preview(template, values)}</WaPhone>
                {abOn && templateB && (
                  <>
                    <span className="wa-preview-label">Message Preview · B</span>
                    <WaPhone title={businessName}>{preview(templateB, valuesB)}</WaPhone>
                  </>
                )}
              </div>
            </div>
            {!live && <p className="wa-muted wa-small">Test mode: messages are saved as queued and go out once BrandGills&apos; WhatsApp line is connected.</p>}
          </>
        )}

        <div className="wa-wizard-nav">
          <button type="button" className="btn btn-secondary" onClick={() => (setError(""), setStep((s) => Math.max(s - 1, 0)))} disabled={step === 0 || saving}>
            <Icon name="chevronLeft" size={13} /> Back
          </button>
          {step < STEPS.length - 1 ? (
            <button type="button" className="btn btn-gold" onClick={next}>
              Continue <Icon name="chevronRight" size={13} />
            </button>
          ) : (
            <button type="button" className="btn btn-gold" onClick={launch} disabled={saving}>
              <Icon name="send" size={13} /> {saving ? "Launching…" : sendMode === "scheduled" ? "Schedule Campaign" : `Launch to ${selected.length} recipient${selected.length === 1 ? "" : "s"}`}
            </button>
          )}
        </div>
      </section>

      <Modal open={viewOpen} onClose={() => setViewOpen(false)} title="Selected Contacts" wide>
        <div className="wa-detail-grid">
          <div>
            <small>Total Selected</small>
            <b>{selected.length}</b>
          </div>
          <div>
            <small>Matched</small>
            <b>{candidates.length}</b>
          </div>
        </div>
        <div className="wa-table-scroll tall">
          <table className="dtable wa-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Name</th>
                <th>Number</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {selected.map((c, i) => (
                <tr key={c.id}>
                  <td>{i + 1}</td>
                  <td>{c.name || "Unnamed"}</td>
                  <td>{formatPhone(c.phone)}</td>
                  <td className="t-right">
                    <button type="button" className="icon-btn" onClick={() => toggleExcluded(c.id)} title="Remove" aria-label={`Remove ${c.name || c.phone}`}>
                      <Icon name="close" size={13} />
                    </button>
                  </td>
                </tr>
              ))}
              {selected.length === 0 && (
                <tr>
                  <td colSpan={4} className="wa-empty-line">
                    No contacts selected
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Modal>
    </div>
  );
}
