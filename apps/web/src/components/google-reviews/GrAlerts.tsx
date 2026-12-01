"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Icon } from "@/components/icons/Icon";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { Avatar, GrSwitch, Stars, useGrFlash, useGrHref } from "@/components/google-reviews/ui";
import { grMarkAlertSeen, grSaveSettings } from "@/lib/actions/google-reviews";
import { ago, EMOTION_LABEL, GR_BASE, type GrFeedback, type GrReview, type GrSettings } from "@/lib/google-reviews/types";

export function GrAlerts({ settings, alerts, feedback, locName, canEdit, now }: { settings: GrSettings; alerts: GrReview[]; feedback: GrFeedback[]; locName: Record<string, string>; canEdit: boolean; now: number }) {
  const [s, setS] = useState(settings);
  const [tab, setTab] = useState<"open" | "done">("open");
  const [busy, start] = useTransition();
  const [flash, flashEl] = useGrFlash();
  const href = useGrHref();
  const open = alerts.filter((r) => !r.reply && !r.alert_seen);
  const done = alerts.filter((r) => r.reply || r.alert_seen);
  const list = tab === "open" ? open : done;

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
  const seen = (id: string) =>
    start(async () => {
      const r = await grMarkAlertSeen(id);
      flash(r.ok ? (r.message ?? "Done") : r.error, r.ok ? "ok" : "bad");
    });

  return (
    <div className="gr-alerts">
      <div className="gr-auto-cols">
        <div className="card">
          <div className="gr-card-h">
            <h3>
              Negative reviews <span className="gr-count">{open.length}</span>
            </h3>
            <div className="gr-tabs small">
              <button type="button" className={`gr-tab${tab === "open" ? " on" : ""}`} onClick={() => setTab("open")}>
                Needs action <span>{open.length}</span>
              </button>
              <button type="button" className={`gr-tab${tab === "done" ? " on" : ""}`} onClick={() => setTab("done")}>
                Handled <span>{done.length}</span>
              </button>
            </div>
          </div>
          {list.length ? (
            <ul className="gr-alert-list">
              {list.map((r) => {
                const hours = (now - new Date(r.reviewed_at).getTime()) / 3600000;
                return (
                  <li key={r.id} className={!r.reply && hours > 24 ? "late" : ""}>
                    <Avatar name={r.reviewer_name} photo={r.reviewer_photo} />
                    <div className="gr-alert-b">
                      <div className="gr-item-top">
                        <b>{r.reviewer_name ?? "Customer"}</b>
                        <Stars n={r.rating} size={12} />
                        <span className="gr-muted">
                          {locName[r.location_id] ?? ""} · {ago(r.reviewed_at, now)}
                        </span>
                      </div>
                      <p>{r.comment || "Rating only, no text"}</p>
                      <div className="gr-item-tags">
                        {r.emotion && <span className="gr-chip">{EMOTION_LABEL[r.emotion]}</span>}
                        {r.topics
                          .filter((t) => t.neg)
                          .map((t) => (
                            <span key={t.t} className="gr-chip bad">
                              {t.t}
                            </span>
                          ))}
                        {r.reply ? <span className="gr-chip ok">Replied</span> : hours > 24 ? <span className="gr-chip bad">Over 24 h without a reply</span> : null}
                      </div>
                    </div>
                    <div className="gr-alert-acts">
                      <Link href={href(`${GR_BASE}/reviews?r=${r.id}`)} className="btn btn-primary btn-sm">
                        <Icon name="reply" size={13} /> {r.reply ? "View" : "Reply"}
                      </Link>
                      {canEdit && !r.reply && !r.alert_seen && (
                        <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => seen(r.id)}>
                          Mark as seen
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="gr-muted">{tab === "open" ? "No negative reviews waiting. 🎉" : "Nothing handled yet."}</p>
          )}
        </div>

        <div className="gr-side">
          <div className="card">
            <div className="gr-card-h">
              <h3>When to alert me</h3>
            </div>
            <div className="field">
              <label>Reviews with</label>
              <CustomSelect
                value={String(s.alert_max_stars)}
                onChange={(v) => canEdit && save({ alert_max_stars: Number(v) })}
                ariaLabel="Alert star level"
                options={[
                  { label: "1 star only", value: "1" },
                  { label: "2 stars or less", value: "2" },
                  { label: "3 stars or less", value: "3" },
                ]}
              />
            </div>
            <label className="gr-toggle">
              <span>
                <b>Also unhappy words</b>
                <small>&quot;rude&quot;, &quot;cold&quot;, &quot;waited 20 minutes&quot; even in a 4★ review</small>
              </span>
              <GrSwitch on={s.alert_words} disabled={!canEdit} label="Alert on unhappy words" onChange={(v) => save({ alert_words: v })} />
            </label>
            <div className="gr-card-h mt-12">
              <h4>Send alerts by</h4>
            </div>
            <label className="gr-toggle">
              <span>
                <b>In the app</b>
                <small>The bell at the top</small>
              </span>
              <GrSwitch on={s.alert_inapp} disabled={!canEdit} label="In-app alerts" onChange={(v) => save({ alert_inapp: v })} />
            </label>
            <label className="gr-toggle">
              <span>
                <b>E-mail</b>
                <small>To your account e-mail</small>
              </span>
              <GrSwitch on={s.alert_email} disabled={!canEdit} label="E-mail alerts" onChange={(v) => save({ alert_email: v })} />
            </label>
            <label className="gr-toggle">
              <span>
                <b>
                  WhatsApp <span className="gr-chip">Soon</span>
                </b>
                <small>Turns on with WhatsApp messaging</small>
              </span>
              <GrSwitch on={s.alert_whatsapp} disabled={!canEdit} label="WhatsApp alerts" onChange={(v) => save({ alert_whatsapp: v })} />
            </label>
          </div>

          <div className="card">
            <div className="gr-card-h">
              <h3>Private notes</h3>
              <span className="gr-muted">From your review page</span>
            </div>
            {feedback.length ? (
              <ul className="gr-notes">
                {feedback.map((f) => (
                  <li key={f.id}>
                    <div className="gr-item-top">
                      {f.rating ? <Stars n={f.rating} size={12} /> : <span className="gr-muted">No rating</span>}
                      <span className="gr-muted">
                        {f.location_id ? `${locName[f.location_id] ?? ""} · ` : ""}
                        {ago(f.created_at, now)}
                      </span>
                    </div>
                    <p>{f.message}</p>
                    {f.contact && (
                      <small>
                        <Icon name="phone" size={11} /> {f.contact}
                      </small>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="gr-muted">Customers can send you a private note from the review page. They show up here.</p>
            )}
          </div>
        </div>
      </div>
      {flashEl}
    </div>
  );
}
