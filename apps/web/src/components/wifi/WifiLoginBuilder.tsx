"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { saveWifiSettings } from "@/lib/actions/wifi";
import {
  AFTER_CONNECT,
  FIELD_TYPES,
  REMEMBER_CHOICES,
  SESSION_CHOICES,
  TYPES_WITH_OPTIONS,
  portalPath,
  type WifiField,
  type WifiFieldMode,
  type WifiFieldType,
  type WifiSettings,
} from "@/lib/wifi/types";
import { PortalFields } from "@/components/wifi/PortalFields";
import { PIcon, PhoneStatus, PortalHero, PortalPerks } from "@/components/wifi/PortalHero";
import { useFlash } from "@/components/wifi/useFlash";

const MODES: WifiFieldMode[] = ["Required", "Optional", "Off"];
const typeLabel = (t: WifiFieldType) => (t === "phone" ? "Mobile" : FIELD_TYPES.find((x) => x.value === t)?.label ?? t);

interface Draft {
  id: string | null;
  label: string;
  type: WifiFieldType;
  options: string[];
  required: boolean;
}

export function WifiLoginBuilder({
  initial,
  brandName,
  logoUrl,
  dial,
  profileLinks,
  testCode,
  testStore,
  canEdit,
}: {
  initial: WifiSettings;
  brandName: string;
  logoUrl: string | null;
  dial: string;
  profileLinks: Record<"google_review" | "instagram" | "website", string | null>;
  testCode: string | null;
  testStore: string | null;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [flash, flashEl] = useFlash();
  const [s, setS] = useState<WifiSettings>(initial);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftErr, setDraftErr] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, start] = useTransition();

  const update = (patch: Partial<WifiSettings>) => {
    setS((x) => ({ ...x, ...patch }));
    setDirty(true);
  };
  const setFields = (fields: WifiField[]) => update({ fields });
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 1 || j >= s.fields.length) return;
    const f = [...s.fields];
    [f[i], f[j]] = [f[j], f[i]];
    setFields(f);
  };

  const saveDraft = () => {
    if (!draft) return;
    const label = draft.label.trim();
    if (!label) return setDraftErr("Write the question.");
    const options = Array.from(new Set(draft.options.map((o) => o.trim()).filter(Boolean)));
    const hasOpts = TYPES_WITH_OPTIONS.includes(draft.type);
    if (hasOpts && options.length < 2) return setDraftErr("Add at least two answers to choose from.");
    const data = { label, type: draft.type, mode: (draft.required ? "Required" : "Optional") as WifiFieldMode, ...(hasOpts ? { options } : { options: undefined }) };
    if (draft.id) setFields(s.fields.map((f) => (f.id === draft.id ? { ...f, ...data } : f)));
    else {
      const used = new Set(s.fields.map((f) => f.id));
      let n = 1;
      while (used.has(`q${n}`)) n++;
      setFields([...s.fields, { id: `q${n}`, ...data }]);
    }
    setDraft(null);
  };

  const afterLink = s.after_url || (s.after_connect !== "nothing" ? profileLinks[s.after_connect] : null);

  return (
    <div className="wf-builder">
      <div className="wf-builder-main">
        <div className="card wf-card">
          <div className="wf-card-h">
            <div>
              <h3>Form questions</h3>
              <p>The mobile number is always asked. Move questions up or down to change the order.</p>
            </div>
          </div>
          <div className="wf-fields">
            {s.fields.map((f, i) => (
              <div className={`wf-frow${f.mode === "Off" ? " off" : ""}`} key={f.id}>
                <div className="wf-order">
                  <button type="button" className="icon-btn" aria-label={`Move ${f.label} up`} disabled={!canEdit || i <= 1} onClick={() => move(i, -1)}>
                    <Icon name="chevronUp" size={14} />
                  </button>
                  <button type="button" className="icon-btn" aria-label={`Move ${f.label} down`} disabled={!canEdit || i === 0 || i === s.fields.length - 1} onClick={() => move(i, 1)}>
                    <Icon name="chevronDown" size={14} />
                  </button>
                </div>
                <div className="wf-frow-main">
                  <b>{f.label}</b>
                  <small>
                    {typeLabel(f.type)}
                    {f.options?.length ? ` · ${f.options.join(", ")}` : ""}
                  </small>
                </div>
                {f.locked ? (
                  <span className="badge badge-neutral">
                    <Icon name="lock" size={11} /> Always asked
                  </span>
                ) : (
                  <div className="wf-modes" role="group" aria-label={`${f.label}: ask as`}>
                    {MODES.map((m) => (
                      <button key={m} type="button" disabled={!canEdit} className={f.mode === m ? "on" : ""} aria-pressed={f.mode === m} onClick={() => setFields(s.fields.map((x) => (x.id === f.id ? { ...x, mode: m } : x)))}>
                        {m}
                      </button>
                    ))}
                  </div>
                )}
                {!f.builtin && canEdit && (
                  <div className="wf-frow-acts">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Edit ${f.label}`}
                      onClick={() => {
                        setDraftErr("");
                        setDraft({ id: f.id, label: f.label, type: f.type, options: f.options?.length ? [...f.options] : ["", ""], required: f.mode === "Required" });
                      }}
                    >
                      <Icon name="edit" size={14} />
                    </button>
                    <button type="button" className="icon-btn" aria-label={`Remove ${f.label}`} onClick={() => setFields(s.fields.filter((x) => x.id !== f.id))}>
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
          {canEdit && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={s.fields.length >= 20}
              onClick={() => {
                setDraftErr("");
                setDraft({ id: null, label: "", type: "choice", options: ["", ""], required: false });
              }}
            >
              <Icon name="plus" size={14} /> Add a question
            </button>
          )}
        </div>

        <div className="card wf-card">
          <div className="wf-card-h">
            <div>
              <h3>Page and WiFi options</h3>
              <p>What guests read, how long they stay online, and what they see after connecting</p>
            </div>
          </div>
          <div className="wf-two">
            <div className="field">
              <label htmlFor="wfs_title">Heading</label>
              <input id="wfs_title" type="text" value={s.welcome_title ?? ""} onChange={(e) => update({ welcome_title: e.target.value })} maxLength={80} placeholder="Free WiFi" disabled={!canEdit} />
            </div>
            <div className="field">
              <label htmlFor="wfs_text">Short line under it</label>
              <input id="wfs_text" type="text" value={s.welcome_text ?? ""} onChange={(e) => update({ welcome_text: e.target.value })} maxLength={240} placeholder="Fill in a few details to connect." disabled={!canEdit} />
            </div>
          </div>
          <div className="field">
            <label>Guests stay online for</label>
            <div className="pill-tabs">
              {SESSION_CHOICES.map((h) => (
                <button type="button" key={h} disabled={!canEdit} className={`pill-tab${s.session_hours === h ? " active" : ""}`} onClick={() => update({ session_hours: h })}>
                  {h === 24 ? "All day" : `${h} hour${h === 1 ? "" : "s"}`}
                </button>
              ))}
            </div>
            <div className="hint">The router uses this when it is connected to BrandGills.</div>
          </div>
          <div className="field">
            <label>Remember returning guests on their phone</label>
            <div className="pill-tabs">
              {REMEMBER_CHOICES.map((d) => (
                <button type="button" key={d} disabled={!canEdit} className={`pill-tab${s.remember_days === d ? " active" : ""}`} onClick={() => update({ remember_days: d })}>
                  {d === 0 ? "Off" : `${d} days`}
                </button>
              ))}
            </div>
            <div className="hint">A remembered guest only taps Connect next time. The form is skipped.</div>
          </div>
          <div className="wf-two">
            <div className="field">
              <label>After connecting, show</label>
              <CustomSelect value={s.after_connect} onChange={(v) => update({ after_connect: v as WifiSettings["after_connect"] })} options={AFTER_CONNECT.map((a) => ({ value: a.value, label: a.label }))} ariaLabel="After connecting" />
            </div>
            {s.after_connect !== "nothing" && (
              <div className="field">
                <label htmlFor="wfs_url">Link</label>
                <input
                  id="wfs_url"
                  type="text"
                  value={s.after_url ?? ""}
                  onChange={(e) => update({ after_url: e.target.value })}
                  maxLength={300}
                  placeholder={profileLinks[s.after_connect] ?? "https://"}
                  disabled={!canEdit}
                />
                <div className="hint">{profileLinks[s.after_connect] ? "Leave empty to use the link from your Brand Profile." : "Add the link guests should open."}</div>
              </div>
            )}
          </div>
        </div>

        {canEdit && (
          <div className="wf-savebar">
            <span>{dirty ? "You have changes that aren't saved yet." : "All changes saved."}</span>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !dirty}
              onClick={() =>
                start(async () => {
                  const r = await saveWifiSettings(s);
                  if (r.ok) {
                    setDirty(false);
                    flash(r.message ?? "Saved");
                    router.refresh();
                  } else flash(r.error, "bad");
                })
              }
            >
              {busy ? "Saving…" : "Save login page"}
            </button>
          </div>
        )}
      </div>

      <aside className="wf-preview-col">
        <div className="wf-phone" aria-label="Preview of the WiFi login page">
          <div className="wf-screen">
          <PhoneStatus />
          <div className="wf-prev">
            <PortalHero brandName={brandName} logoUrl={logoUrl} storeName={testStore ?? "Your store"} />
            <div className="wp-card">
              <div className="wp-head">
                <h1>{s.welcome_title || "Free WiFi"}</h1>
                <p>{s.welcome_text || "Fill in a few details to connect."}</p>
                <PortalPerks hours={s.session_hours} />
              </div>
              <PortalFields fields={s.fields} dial={dial} values={{}} preview />
              <div className="wp-checks">
                <label className="wp-check">
                  <input type="checkbox" disabled />
                  <span>Send me offers from {brandName}</span>
                </label>
                <label className="wp-check">
                  <input type="checkbox" disabled />
                  <span>I accept the WiFi terms</span>
                </label>
              </div>
              <button type="button" className="wp-btn" tabIndex={-1}>
                <PIcon d="wifi" size={18} />
                Connect to WiFi
                <span className="wp-arrow" aria-hidden>
                  →
                </span>
              </button>
              {afterLink && <small className="wf-prev-note">After connecting: {AFTER_CONNECT.find((a) => a.value === s.after_connect)?.label}</small>}
            </div>
          </div>
          </div>
        </div>
        {testCode ? (
          <a className="btn btn-secondary btn-block" href={portalPath(testCode)} target="_blank" rel="noopener noreferrer">
            <Icon name="external" size={14} /> Open the live page{dirty ? " (save first)" : ""}
          </a>
        ) : (
          <p className="wf-note">Add a store to open the live login page.</p>
        )}
      </aside>

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Edit question" : "Add a question"}>
        {draft && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveDraft();
            }}
          >
            <div className="field">
              <label htmlFor="wfq_label">Question</label>
              <input id="wfq_label" type="text" value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} maxLength={120} placeholder="e.g. What do you usually order?" autoFocus />
            </div>
            <div className="field">
              <label>Answer type</label>
              <div className="wf-types">
                {FIELD_TYPES.map((t) => (
                  <button
                    type="button"
                    key={t.value}
                    className={draft.type === t.value ? "on" : ""}
                    aria-pressed={draft.type === t.value}
                    onClick={() => setDraft({ ...draft, type: t.value, options: TYPES_WITH_OPTIONS.includes(t.value) && draft.options.length < 2 ? ["", ""] : draft.options })}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            {TYPES_WITH_OPTIONS.includes(draft.type) && (
              <div className="field">
                <label>Answers to choose from</label>
                <div className="wf-opts">
                  {draft.options.map((o, i) => (
                    <div className="wf-opt" key={i}>
                      <input
                        type="text"
                        value={o}
                        maxLength={60}
                        placeholder={`Answer ${i + 1}`}
                        aria-label={`Answer ${i + 1}`}
                        onChange={(e) => setDraft({ ...draft, options: draft.options.map((x, k) => (k === i ? e.target.value : x)) })}
                      />
                      <button type="button" className="icon-btn" aria-label={`Remove answer ${i + 1}`} disabled={draft.options.length <= 2} onClick={() => setDraft({ ...draft, options: draft.options.filter((_, k) => k !== i) })}>
                        <Icon name="close" size={13} />
                      </button>
                    </div>
                  ))}
                </div>
                {draft.options.length < 12 && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDraft({ ...draft, options: [...draft.options, ""] })}>
                    <Icon name="plus" size={13} /> Add an answer
                  </button>
                )}
              </div>
            )}
            <label className="wf-req">
              <input type="checkbox" checked={draft.required} onChange={(e) => setDraft({ ...draft, required: e.target.checked })} />
              Guests must answer this
            </label>
            {draftErr && <div className="form-err mb-12">{draftErr}</div>}
            <div className="wf-modal-acts">
              <button type="button" className="btn btn-secondary" onClick={() => setDraft(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                {draft.id ? "Save question" : "Add question"}
              </button>
            </div>
          </form>
        )}
      </Modal>
      {flashEl}
    </div>
  );
}
