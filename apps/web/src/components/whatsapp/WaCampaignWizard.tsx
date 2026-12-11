"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { DatePicker } from "@/components/ui/DatePicker";
import { Modal } from "@/components/ui/Modal";
import { createWaCampaign, type WaTemplateChoice } from "@/lib/actions/whatsapp";
import {
  CONTACT_NAME,
  WA_FREQUENCY_CAPS,
  WA_TEMPLATE_CATEGORIES,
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
import { CustomSelect } from "@/components/ui/CustomSelect";

const DEFAULT_BASE = "/brand/marketing/whatsapp/campaigns";
const STEPS = ["Details", "Audience", "Template", "Schedule", "Review"];
const VARIABLE_MODES = [
  { value: "name", label: "Contact's name" },
  { value: "custom", label: "Same for everyone" },
];
/** Send times every 15 minutes, in the site's own dropdown. */
const TIMES = Array.from({ length: 96 }, (_, i) => {
  const h = Math.floor(i / 4);
  const m = String((i % 4) * 15).padStart(2, "0");
  return { value: `${String(h).padStart(2, "0")}:${m}`, label: `${h % 12 || 12}:${m} ${h < 12 ? "am" : "pm"}` };
});

/** Where a contact came from (Contact Type filter). */
const SOURCE_LABEL: Record<WaContact["source"], string> = { manual: "Added by you", import: "Imported", inbound: "Messaged you", captive_portal: "WiFi guests" };
/** The country of a number, from its calling code (Country filter). Longest codes first. */
const CALLING_CODES: [string, string][] = [
  ["971", "UAE"], ["966", "Saudi Arabia"], ["974", "Qatar"], ["968", "Oman"], ["973", "Bahrain"], ["965", "Kuwait"], ["880", "Bangladesh"], ["977", "Nepal"],
  ["91", "India"], ["92", "Pakistan"], ["94", "Sri Lanka"], ["44", "UK"], ["65", "Singapore"], ["61", "Australia"], ["1", "USA / Canada"],
];
function countryOf(phone: string): string {
  const d = String(phone ?? "").replace(/\D/g, "");
  return CALLING_CODES.find(([code]) => d.startsWith(code))?.[1] ?? "Other";
}
const NO_TAG = "__no_tag__";

export interface Values {
  variables: Record<string, string>;
  headerValue: string;
  buttonValues: string[];
}
export const emptyValues = (t: WaTemplate | undefined): Values => ({
  // The first variable is almost always the person's name.
  variables: Object.fromEntries(templateVariables(t?.body ?? "").map((v, i) => [v, i === 0 ? CONTACT_NAME : ""])),
  headerValue: "",
  buttonValues: [],
});

/** What's still missing before this template can be sent ("" when ready). */
export function templateError(t: WaTemplate | undefined, v: Values): string {
  if (!t) return "Select an approved template";
  if (templateVariables(t.body).some((key) => !String(v.variables[key] ?? "").trim())) return `Fill in a value for every variable in "${t.name}", or switch it to "Contact's name"`;
  if (headerNeedsValue(t) && t.header_type === "text" && !v.headerValue.trim()) return `Fill in the header text for "${t.name}"`;
  if (headerNeedsValue(t) && t.header_type !== "text" && !v.headerValue.trim() && !t.header_media_url) return `Provide a public ${t.header_type} link for the header of "${t.name}"`;
  const dyn = dynamicButtons(t.buttons);
  if (dyn.some((_, i) => !String(v.buttonValues[i] ?? "").trim())) return `Fill in the button value${dyn.length > 1 ? "s" : ""} for "${t.name}"`;
  return "";
}

/** Header value, variables and button values for one template (the main one, or template B in an A/B test). */
export function VariableFields({ template, values, onChange }: { template: WaTemplate | undefined; values: Values; onChange: (next: Values) => void }) {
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
          <label>Fill variables</label>
          {names.map((name) => {
            const personal = values.variables[name] === CONTACT_NAME;
            return (
              <div className="wa-var-row" key={name}>
                <code>{`{{${name}}}`}</code>
                <CustomSelect
                  value={personal ? "name" : "custom"}
                  onChange={(v) => onChange({ ...values, variables: { ...values.variables, [name]: v === "name" ? CONTACT_NAME : "" } })}
                  options={VARIABLE_MODES}
                  ariaLabel={`Value for variable ${name}`}
                />
                {!personal && <input type="text" value={values.variables[name] ?? ""} onChange={(e) => onChange({ ...values, variables: { ...values.variables, [name]: e.target.value } })} placeholder="Value sent to every recipient" aria-label={`Text for variable ${name}`} />}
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
  base: BASE = DEFAULT_BASE,
  contactsHref = "/brand/marketing/whatsapp/contacts",
  templatesHref = "/brand/marketing/whatsapp/templates",
}: {
  contacts: WaContact[];
  /** Approved templates only. */
  templates: WaTemplate[];
  presetTemplate: string | null;
  /** A follow-up from a campaign's recipients view arrives with its audience. */
  preset: WizardPreset | null;
  businessName: string;
  live: boolean;
  /** Where the campaigns live: WhatsApp Marketing, or AI Content Studio → Messaging. */
  base?: string;
  contactsHref?: string;
  templatesHref?: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [saving, startSaving] = useTransition();
  const stepperRef = useRef<HTMLOListElement>(null);
  const firstStep = useRef(true);
  // A new step starts at the top: after Continue at the bottom of a long step, bring the stepper back into view.
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    const el = stepperRef.current;
    if (el && el.getBoundingClientRect().top < 60) el.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [step]);
  const goTo = (i: number) => {
    setError("");
    setStep(Math.max(0, Math.min(i, STEPS.length - 1)));
  };

  const [name, setName] = useState(preset ? `Follow-up: ${preset.label}`.slice(0, 90) : "");
  const [description, setDescription] = useState("");

  const [everyone, setEveryone] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [types, setTypes] = useState<WaContact["source"][]>([]);
  const [countries, setCountries] = useState<string[]>([]);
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
  const typeCounts = useMemo(() => (Object.keys(SOURCE_LABEL) as WaContact["source"][]).map((t) => ({ t, count: contacts.filter((c) => c.source === t).length })).filter((x) => x.count > 0), [contacts]);
  const countryCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of contacts) m.set(countryOf(c.phone), (m.get(countryOf(c.phone)) ?? 0) + 1);
    return Array.from(m, ([country, count]) => ({ country, count })).sort((a, b) => b.count - a.count);
  }, [contacts]);

  // Everyone the filters match; people who opted out are never targeted.
  const matched = useMemo(() => {
    if (preset) {
      const wanted = new Set(preset.contactIds);
      return contacts.filter((c) => wanted.has(c.id));
    }
    if (everyone) return contacts;
    if (!tags.length && !types.length && !countries.length) return [];
    // Within a group any choice matches ("vip" or "Campaigns"); the groups combine (WiFi guests and vip and UAE).
    const lower = tags.map((t) => t.toLowerCase());
    return contacts.filter(
      (c) =>
        (!types.length || types.includes(c.source)) &&
        (!countries.length || countries.includes(countryOf(c.phone))) &&
        (!tags.length || (lower.includes(NO_TAG) && c.tags.length === 0) || c.tags.some((t) => lower.includes(t.toLowerCase()))),
    );
  }, [contacts, preset, everyone, tags, types, countries]);
  const candidates = matched.filter((c) => c.opted_in);
  const optedOut = matched.length - candidates.length;
  const selected = candidates.filter((c) => !excluded.has(c.id));
  const hasFilter = !!preset || everyone || tags.length > 0 || types.length > 0 || countries.length > 0;

  const audienceLabel = preset
    ? preset.label
    : everyone
      ? "All contacts"
      : [types.map((t) => SOURCE_LABEL[t]).join(" or "), tags.map((t) => (t === NO_TAG ? "No tag" : t)).join(" or "), countries.join(" or ")].filter(Boolean).join(" · ");
  const scheduledAt = sendMode === "scheduled" && date && time ? new Date(`${date}T${time}`) : null;
  const today = new Date().toLocaleDateString("en-CA");
  // Only shown on the Schedule step, which never renders on the server.
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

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

  // Enter in a text box moves on, like pressing Continue.
  const onEnter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      next();
    }
  };

  return (
    <div className="wa-page wa-wizard">
      <Link href={BASE} className="wa-back-link">
        <Icon name="chevronLeft" size={14} /> Back to campaigns
      </Link>

      <ol className="wa-stepper" ref={stepperRef}>
        {STEPS.map((s, i) => (
          <li key={s} className={i < step ? "done" : i === step ? "on" : ""} aria-current={i === step ? "step" : undefined}>
            {i < step ? (
              // Finished steps can be opened again to change them.
              <button type="button" onClick={() => goTo(i)} disabled={saving} title={`Back to ${s}`}>
                <span>
                  <Icon name="check" size={12} />
                </span>
                <b>{s}</b>
              </button>
            ) : (
              <>
                <span>{i + 1}</span>
                <b>{s}</b>
              </>
            )}
          </li>
        ))}
      </ol>

      {/* Any change in the step clears the last message (Continue sets it again if something is still missing). */}
      <section className="wa-card wa-wizard-card" onClickCapture={() => error && setError("")} onChangeCapture={() => error && setError("")}>
        {step === 0 && (
          <>
            <h2>Campaign details</h2>
            <p className="wa-muted">Give your campaign a name your team will recognise. Customers don&apos;t see it.</p>
            <div className="field">
              <label htmlFor="wc_name">
                Campaign name <span className="req">*</span>
              </label>
              <input id="wc_name" type="text" value={name} onChange={(e) => setName(e.target.value.slice(0, 90))} onKeyDown={onEnter} placeholder="e.g. Diwali week offer" maxLength={90} autoFocus />
            </div>
            <div className="field">
              <label htmlFor="wc_desc">
                Description <span className="wa-optional">(optional)</span>
              </label>
              <input id="wc_desc" type="text" value={description} onChange={(e) => setDescription(e.target.value.slice(0, 300))} onKeyDown={onEnter} placeholder="What is this campaign for?" maxLength={300} />
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <h2>Select audience</h2>
            <p className="wa-muted">Choose who receives this campaign from your contacts.</p>
            <div className="wa-audience">
              <div>
                {preset ? (
                  <div className="wa-preset">
                    <b>
                      <Icon name="users" size={14} /> Follow-up audience
                    </b>
                    <p>{preset.label}</p>
                    <p className="wa-muted">These people came from the campaign&apos;s recipients list. Use “View selected” to remove anyone before sending.</p>
                  </div>
                ) : contacts.length === 0 ? (
                  <div className="wa-preset">
                    <b>No contacts yet</b>
                    <p className="wa-muted">Add the people you want to message first.</p>
                    <Link href={contactsHref} className="btn btn-gold btn-sm">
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
                            setTypes([]);
                            setCountries([]);
                          }}
                        >
                          All contacts ({contacts.length})
                        </button>
                      </div>
                    </div>
                    {typeCounts.length > 0 && (
                      <div className="wa-filter-group">
                        <span>Contact type</span>
                        <div>
                          {typeCounts.map(({ t, count }) => (
                            <button key={t} type="button" className={`wa-pill-btn${types.includes(t) ? " on" : ""}`} onClick={() => { setEveryone(false); setTypes((l) => (l.includes(t) ? l.filter((x) => x !== t) : [...l, t])); }}>
                              {SOURCE_LABEL[t]} ({count})
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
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
                              No tag ({untagged})
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    {countryCounts.length > 0 && (
                      <div className="wa-filter-group">
                        <span>Country</span>
                        <div>
                          {countryCounts.map(({ country, count }) => (
                            <button key={country} type="button" className={`wa-pill-btn${countries.includes(country) ? " on" : ""}`} onClick={() => { setEveryone(false); setCountries((l) => (l.includes(country) ? l.filter((x) => x !== country) : [...l, country])); }}>
                              {country} ({count})
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <p className="wa-muted">
                      {hasFilter ? "" : "Nothing is targeted until you choose. "}Pick a Contact type, Tag or Country (or All contacts). Choices in one group add up; groups combine: e.g. WiFi guests + vip + UAE = only WiFi guests in the UAE tagged vip.
                    </p>
                  </>
                )}
              </div>
              <aside className="wa-recipient-preview">
                <span>Recipients</span>
                <b>{selected.length.toLocaleString("en-IN")}</b>
                <small>{candidates.length !== selected.length ? `of ${candidates.length} matched, ${candidates.length - selected.length} removed` : selected.length === 1 ? "person gets this campaign" : "people get this campaign"}</small>
                {selected.length > 0 && (
                  <ul className="wa-rp-list">
                    {selected.slice(0, 5).map((c) => (
                      <li key={c.id}>
                        <b>{c.name || "Unnamed"}</b> <span>{formatPhone(c.phone)}</span>
                      </li>
                    ))}
                    {selected.length > 5 && <li className="wa-muted">and {selected.length - 5} more</li>}
                  </ul>
                )}
                {optedOut > 0 && <em title="They tapped a stop button or sent STOP">{optedOut} opted out: excluded automatically</em>}
                {candidates.length > 0 && (
                  <>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setViewOpen(true)}>
                      <Icon name="eye" size={12} /> View selected
                    </button>
                    <label className="wa-consent">
                      <input type="checkbox" checked={excluded.size === 0} onChange={(e) => setExcluded(e.target.checked ? new Set() : new Set(candidates.map((c) => c.id)))} />
                      <span>Select all</span>
                    </label>
                  </>
                )}
              </aside>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h2>Select template</h2>
            <p className="wa-muted">
              Only templates WhatsApp has approved can be sent.{" "}
              {templates.length > 0 && (
                <Link href={templatesHref} className="wa-inline-link">
                  Create a new template
                </Link>
              )}
            </p>
            {templates.length === 0 ? (
              <div className="wa-preset">
                <b>No approved templates yet</b>
                <p className="wa-muted">Create one, then wait for WhatsApp to approve it (usually a few hours).</p>
                <Link href={templatesHref} className="btn btn-gold btn-sm">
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
                      // The old message was about the template just swapped out.
                      setError("");
                      if (templateBId === t.id) setTemplateBId("");
                    }}
                  >
                    <span className="wa-tile-top">
                      <b>{t.name}</b>
                      {templateId === t.id ? (
                        <span className="wa-tile-tick" aria-label="Selected">
                          <Icon name="check" size={11} />
                        </span>
                      ) : (
                        <span className="badge badge-neutral">{WA_TEMPLATE_CATEGORIES.find((c) => c.value === t.category)?.label ?? t.category}</span>
                      )}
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
                  <input
                    type="checkbox"
                    checked={abOn}
                    onChange={(e) => {
                      setAbOn(e.target.checked);
                      setError("");
                    }}
                  />
                  <span>
                    <b>A/B test with a second template</b>
                    <br />
                    Half the audience (picked at random) gets template A, half gets template B. Then compare read and click rates.
                  </span>
                </label>
                {abOn && (
                  <>
                    <div className="field">
                      <label>Template B</label>
                      <CustomSelect
                        value={templateBId}
                        onChange={(v) => {
                          setTemplateBId(v);
                          setValuesB(emptyValues(templates.find((t) => t.id === v)));
                          setError("");
                        }}
                        options={[{ value: "", label: "Choose a different approved template" }, ...templates.filter((t) => t.id !== templateId).map((t) => ({ value: t.id, label: t.name }))]}
                        ariaLabel="Template B"
                      />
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
              <button type="button" className={`wa-tile${sendMode === "now" ? " on" : ""}`} aria-pressed={sendMode === "now"} onClick={() => (setSendMode("now"), setError(""))}>
                <b>Send now</b>
                <small>Starts as soon as you launch</small>
              </button>
              <button type="button" className={`wa-tile${sendMode === "scheduled" ? " on" : ""}`} aria-pressed={sendMode === "scheduled"} onClick={() => setSendMode("scheduled")}>
                <b>Schedule for later</b>
                <small>Pick a date and time</small>
              </button>
            </div>
            {sendMode === "scheduled" && (
              <div className="wa-row-2">
                <div className="field">
                  <label htmlFor="wc_date">Date</label>
                  <DatePicker id="wc_date" name="schedule_date" value={date} onChange={(v) => (setDate(v), setError(""))} min={today} placeholder="Pick a date" />
                </div>
                <div className="field">
                  <label>Time</label>
                  <CustomSelect value={time} onChange={(v) => (setTime(v), setError(""))} options={TIMES} ariaLabel="Send time" icon="clock" />
                  <div className="hint">Your time zone: {timeZone}</div>
                </div>
              </div>
            )}
            <div className="field">
              <label>Frequency cap</label>
              <p className="wa-muted">Skip people who already got a campaign recently. Too many marketing messages make WhatsApp block delivery, and people report spam.</p>
              <div className="wa-tiles four">
                {WA_FREQUENCY_CAPS.map((f) => (
                  <button key={f.value} type="button" className={`wa-tile${cap === f.value ? " on" : ""}`} aria-pressed={cap === f.value} onClick={() => setCap(f.value)}>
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
            <h2>Review &amp; launch</h2>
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
                <span className="wa-preview-label">Message preview{abOn && templateB ? " · A" : ""}</span>
                <WaPhone title={businessName}>{preview(template, values)}</WaPhone>
                {abOn && templateB && (
                  <>
                    <span className="wa-preview-label">Message preview · B</span>
                    <WaPhone title={businessName}>{preview(templateB, valuesB)}</WaPhone>
                  </>
                )}
              </div>
            </div>
            {!live && <p className="wa-muted wa-small">Test mode: messages are saved as queued and go out once BrandGills&apos; WhatsApp line is connected.</p>}
          </>
        )}

        {error && (
          <div className="wa-notice err wa-wizard-err" role="alert">
            <Icon name="warning" size={14} /> {error}
          </div>
        )}

        <div className="wa-wizard-nav">
          {step === 0 ? (
            <Link href={BASE} className="btn btn-secondary">
              Cancel
            </Link>
          ) : (
            <button type="button" className="btn btn-secondary" onClick={() => goTo(step - 1)} disabled={saving}>
              <Icon name="chevronLeft" size={13} /> Back
            </button>
          )}
          <span className="wa-wizard-count">
            Step {step + 1} of {STEPS.length}
          </span>
          {step < STEPS.length - 1 ? (
            <button type="button" className="btn btn-gold" onClick={next}>
              Continue <Icon name="chevronRight" size={13} />
            </button>
          ) : (
            <button type="button" className="btn wa-btn-resend" onClick={launch} disabled={saving}>
              <Icon name="send" size={13} /> {saving ? "Launching…" : sendMode === "scheduled" ? "Schedule campaign" : `Launch to ${selected.length} recipient${selected.length === 1 ? "" : "s"}`}
            </button>
          )}
        </div>
      </section>

      <Modal open={viewOpen} onClose={() => setViewOpen(false)} title="Selected contacts" wide>
        <div className="wa-detail-grid">
          <div>
            <small>Total selected</small>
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
