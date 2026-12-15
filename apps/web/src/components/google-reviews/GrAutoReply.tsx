"use client";

import { useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icons/Icon";
import { Avatar, GrSwitch, Stars, useGrFlash } from "@/components/google-reviews/ui";
import { grApproveDrafts, grPublishReply, grSaveDraft, grSaveSettings, grSetRule } from "@/lib/actions/google-reviews";
import { ago, RULE_LABEL, RULE_ROWS, RULE_TEXT, templateReply, type GrReview, type GrSettings, type GrTone, type RuleMode } from "@/lib/google-reviews/types";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

type QueueItem = GrReview & { location: string };
const TONES: { id: GrTone; label: string; sub: string }[] = [
  { id: "warm", label: "Warm & friendly", sub: "Personal, upbeat" },
  { id: "pro", label: "Professional", sub: "Polite, formal" },
  { id: "short", label: "Short & sweet", sub: "One or two lines" },
];
const SAMPLE = { reviewer_name: "Sara Ahmed", rating: 5, comment: "Lovely flat white and the staff were so friendly. Will come back!" };

export function GrAutoReply({ settings, brand, queue, connected, canEdit, autoCount, now }: { settings: GrSettings; brand: string; queue: QueueItem[]; connected: boolean; canEdit: boolean; autoCount: number; now: number }) {
  const [s, setS] = useState(settings);
  const [kw, setKw] = useState("");
  const [busy, start] = useTransition();
  const [flash, flashEl] = useGrFlash();

  const save = (patch: Partial<GrSettings>) => {
    const prev = s;
    setS((x) => ({ ...x, ...patch }));
    start(async () => {
      const r = await grSaveSettings(patch);
      if (r.ok) flash(r.message ?? "Saved");
      else {
        setS(prev);
        flash(r.error, "bad");
      }
    });
  };
  const setRule = (key: keyof GrSettings["rules"], mode: RuleMode) => {
    const prev = s;
    setS((x) => ({ ...x, rules: { ...x.rules, [key]: mode } }));
    start(async () => {
      const r = await grSetRule(key, mode);
      if (r.ok) flash("Rule saved");
      else {
        setS(prev);
        flash(r.error, "bad");
      }
    });
  };
  const addKw = () => {
    const k = kw.trim();
    if (!k || s.keywords.includes(k) || s.keywords.length >= 12) return;
    setKw("");
    save({ keywords: [...s.keywords, k] });
  };

  return (
    <div className="gr-auto">
      <div className="gr-auto-cols">
        <div className="card">
          <div className="gr-card-h">
            <h3>Reply rules</h3>
            <span className="gr-muted">AI auto-replied to {autoCount} review{autoCount === 1 ? "" : "s"} in 30 days</span>
          </div>
          <ul className="gr-rules">
            {RULE_ROWS.map((row) => {
              const mode = s.rules[row.key];
              return (
                <li key={row.key}>
                  <div className="gr-rule-t">
                    <b>{row.title}</b>
                    <small>{RULE_TEXT[mode]}</small>
                  </div>
                  <div className="gr-seg" role="radiogroup" aria-label={row.title}>
                    {row.modes.map((m) => (
                      <button key={m} type="button" role="radio" aria-checked={mode === m} className={`gr-seg-b${mode === m ? " on" : ""}`} disabled={!canEdit || busy || row.modes.length === 1} onClick={() => setRule(row.key, m)}>
                        {RULE_LABEL[m]}
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="gr-note">Negative reviews are never answered automatically: a person should read them first. AI still writes a suggestion for you.</p>
        </div>

        <div className="card">
          <div className="gr-card-h">
            <h3>Reply style</h3>
          </div>
          <div className="gr-tones">
            {TONES.map((t) => (
              <button key={t.id} type="button" className={`gr-tone${s.tone === t.id ? " on" : ""}`} disabled={!canEdit} onClick={() => save({ tone: t.id })}>
                <b>{t.label}</b>
                <small>{t.sub}</small>
              </button>
            ))}
          </div>
          <div className="field mt-12">
            <label htmlFor="gr_kw">SEO keywords</label>
            <div className="gr-kw">
              {s.keywords.map((k) => (
                <span key={k} className="gr-chip gold">
                  {k}
                  {canEdit && (
                    <button type="button" aria-label={`Remove ${k}`} onClick={() => save({ keywords: s.keywords.filter((x) => x !== k) })}>
                      <Icon name="close" size={10} />
                    </button>
                  )}
                </span>
              ))}
              {canEdit && s.keywords.length < 12 && (
                <input
                  id="gr_kw"
                  type="text"
                  value={kw}
                  maxLength={40}
                  placeholder={s.keywords.length ? "Add another" : "e.g. specialty coffee"}
                  onChange={(e) => setKw(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      addKw();
                    }
                  }}
                  onBlur={addKw}
                />
              )}
            </div>
            <small className="gr-muted">AI works these into replies when they fit, which helps people find you on Google.</small>
          </div>
          <div className="field">
            <label htmlFor="gr_sig">Sign replies as</label>
            <input id="gr_sig" type="text" defaultValue={s.signature ?? ""} maxLength={60} placeholder={`Team ${brand}`} disabled={!canEdit} onBlur={(e) => e.target.value.trim() !== (s.signature ?? "") && save({ signature: e.target.value.trim() || null })} />
          </div>
          <label className="gr-toggle">
            <span>
              <b>Reply in the reviewer&apos;s language</b>
              <small>Arabic review → Arabic reply</small>
            </span>
            <GrSwitch on={s.same_language} disabled={!canEdit} label="Reply in the reviewer's language" onChange={(v) => save({ same_language: v })} />
          </label>
          <div className="gr-sample">
            <span className="gr-muted">Example reply</span>
            <p>{templateReply(SAMPLE, s.tone, { brand, location: "Downtown", keywords: s.keywords, signature: s.signature })}</p>
          </div>
        </div>
      </div>

      <ApprovalQueue queue={queue} connected={connected} canEdit={canEdit} now={now} flash={flash} />
      {flashEl}
    </div>
  );
}

/** AI drafts waiting for approval: swipe right to publish, left to skip (or use the buttons). */
function ApprovalQueue({ queue, connected, canEdit, now, flash }: { queue: QueueItem[]; connected: boolean; canEdit: boolean; now: number; flash: (t: string, tone?: "ok" | "bad") => void }) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const [edit, setEdit] = useState<string | null>(null);
  const [dx, setDx] = useState(0);
  const startX = useRef<number | null>(null);
  const [busy, start] = useTransition();
  const left = queue.filter((q) => !skipped.includes(q.id));
  const top = left[0];

  const approve = (item: QueueItem, text?: string) =>
    start(async () => {
      const r = text !== undefined ? await grPublishReply(item.id, text, true) : await grApproveDrafts([item.id]);
      setDx(0);
      setEdit(null);
      if (r.ok) flash(r.message ?? "Published");
      else flash(r.error, "bad");
    });
  const skip = (item: QueueItem) => {
    setDx(0);
    setSkipped((x) => [...x, item.id]);
  };
  const approveAll = () =>
    start(async () => {
      const r = await grApproveDrafts(left.map((q) => q.id));
      if (r.ok) flash(r.message ?? "Published");
      else flash(r.error, "bad");
    });

  return (
    <div className="card gr-queue mt-16">
      <div className="gr-card-h">
        <h3>
          Waiting for your approval <span className="gr-count">{left.length}</span>
        </h3>
        {canEdit && left.length > 1 && (
          <button type="button" className="btn btn-primary btn-sm" disabled={busy || !connected} onClick={approveAll}>
            <Icon name="check" size={13} /> Approve all {left.length}
          </button>
        )}
      </div>
      {!connected && left.length > 0 && <p className="gr-note">Connect your Google Business Profile (Locations &amp; QR) to publish approved replies.</p>}
      {top ? (
        <div className="gr-swipe">
          {left[1] && <div className="gr-swipe-card behind" aria-hidden />}
          <div
            className={`gr-swipe-card${dx > 60 ? " yes" : dx < -60 ? " no" : ""}`}
            style={{ transform: `translateX(${dx}px) rotate(${dx / 30}deg)` }}
            onPointerDown={(e) => {
              if (!canEdit || edit || (e.target as HTMLElement).closest("button, textarea")) return;
              startX.current = e.clientX;
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => startX.current !== null && setDx(e.clientX - startX.current)}
            onPointerUp={() => {
              if (startX.current === null) return;
              startX.current = null;
              if (dx > 120 && connected) approve(top);
              else if (dx < -120) skip(top);
              else setDx(0);
            }}
          >
            <div className="gr-detail-h">
              <Avatar name={top.reviewer_name} photo={top.reviewer_photo} />
              <div>
                <b>{top.reviewer_name ?? "Customer"}</b>
                <span className="gr-muted">
                  {top.location && `${top.location} · `}
                  {ago(top.reviewed_at, now)}
                </span>
              </div>
              <Stars n={top.rating} />
            </div>
            <p className="gr-comment">{top.comment || <i className="gr-muted">Rating only</i>}</p>
            <div className="gr-reply">
              <div className="gr-reply-h">
                <span>
                  <Icon name="ai" size={13} /> AI reply
                </span>
              </div>
              {edit === top.id ? <EditDraft item={top} busy={busy} onCancel={() => setEdit(null)} onPublish={(t) => approve(top, t)} onSave={(t) => start(async () => { const r = await grSaveDraft(top.id, t); flash(r.ok ? (r.message ?? "Saved") : r.error, r.ok ? "ok" : "bad"); setEdit(null); })} /> : <p>{top.draft}</p>}
            </div>
            {canEdit && edit !== top.id && (
              <div className="gr-swipe-acts">
                <button type="button" className="btn btn-secondary" onClick={() => skip(top)} disabled={busy}>
                  <Icon name="close" size={13} /> Skip
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setEdit(top.id)} disabled={busy}>
                  <Icon name="edit" size={13} /> Edit
                </button>
                <button type="button" className="btn btn-primary" onClick={() => approve(top)} disabled={busy || !connected}>
                  <Icon name="check" size={13} /> {busy ? "Publishing…" : "Approve & publish"}
                </button>
              </div>
            )}
            {canEdit && <small className="gr-swipe-hint">Tip: swipe right to approve, left to skip</small>}
          </div>
        </div>
      ) : (
        <p className="gr-muted">{skipped.length ? "You skipped the rest. They stay in Reviews as AI drafts." : "Nothing waiting. New AI drafts land here when reviews come in."}</p>
      )}
    </div>
  );
}

function EditDraft({ item, busy, onCancel, onSave, onPublish }: { item: QueueItem; busy: boolean; onCancel: () => void; onSave: (t: string) => void; onPublish: (t: string) => void }) {
  const [t, setT] = useState(item.draft ?? "");
  return (
    <>
      <textarea rows={4} value={t} maxLength={4000} onChange={(e) => setT(e.target.value)} aria-label="Edit AI reply" />
      <FieldSuggest kind="review_reply" />
      <div className="gr-compose-acts">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSave(t)} disabled={busy || !t.trim()}>
          Save draft
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => onPublish(t)} disabled={busy || !t.trim()}>
          Publish
        </button>
      </div>
    </>
  );
}
