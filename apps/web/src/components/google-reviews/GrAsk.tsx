"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/icons/Icon";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useGrFlash } from "@/components/google-reviews/ui";
import { grCreateRequest } from "@/lib/actions/google-reviews";
import { ago, AUDIENCES, fillTemplate, REQUEST_TEMPLATES, reviewPagePath, type GrRequest } from "@/lib/google-reviews/types";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

type Aud = GrRequest["audience"];
type When = GrRequest["send_when"];
const WHEN: { id: When; label: string; sub: string }[] = [
  { id: "2h", label: "2 hours after the visit", sub: "Best reply rate" },
  { id: "next", label: "Next morning", sub: "10:00" },
  { id: "now", label: "Right away", sub: "To everyone in the group" },
];
const AUD_ICON: Record<Aud, "wifi" | "loyalty" | "users"> = { wifi: "wifi", loyalty: "loyalty", recent: "users" };
const STATUS: Record<GrRequest["status"], string> = { queued: "Queued", sending: "Sending", sent: "Sent" };

export function GrAsk({ brand, locations, requests, sizes, site, canEdit, now }: { brand: string; locations: { id: string; title: string }[]; requests: GrRequest[]; sizes: Record<Aud, number>; site: string; canEdit: boolean; now: number }) {
  const [aud, setAud] = useState<Aud>(sizes.wifi ? "wifi" : sizes.loyalty ? "loyalty" : "recent");
  const [loc, setLoc] = useState(locations[0]?.id ?? "");
  const [tpl, setTpl] = useState<keyof typeof REQUEST_TEMPLATES>("thanks");
  const [msg, setMsg] = useState(REQUEST_TEMPLATES.thanks.text);
  const [when, setWhen] = useState<When>("2h");
  const [busy, start] = useTransition();
  const [flash, flashEl] = useGrFlash();
  const locTitle = locations.find((l) => l.id === loc)?.title ?? "";
  const link = loc ? `${site}${reviewPagePath(loc)}` : `${site}/review/…`;
  const preview = fillTemplate(msg, { name: "Sara", brand, location: locTitle, link });
  const locName = new Map(locations.map((l) => [l.id, l.title]));

  const send = () =>
    start(async () => {
      const r = await grCreateRequest({ audience: aud, location_id: loc || null, send_when: when, message: msg });
      flash(r.ok ? (r.message ?? "Queued") : r.error, r.ok ? "ok" : "bad");
    });

  return (
    <div className="gr-ask">
      <div className="gr-ask-cols">
        <div className="card">
          <div className="gr-step">
            <span>1</span>
            <h3>Who gets it</h3>
          </div>
          <div className="gr-auds">
            {AUDIENCES.map((a) => (
              <button key={a.id} type="button" className={`gr-aud${aud === a.id ? " on" : ""}`} onClick={() => setAud(a.id)}>
                <span className="gr-aud-ic">
                  <Icon name={AUD_ICON[a.id]} size={16} />
                </span>
                <b>{a.title}</b>
                <small>{a.sub}</small>
                <em>{sizes[a.id].toLocaleString("en-US")} people</em>
              </button>
            ))}
          </div>

          <div className="gr-step mt-16">
            <span>2</span>
            <h3>Message</h3>
          </div>
          {locations.length > 1 && (
            <div className="field">
              <label>Review link for</label>
              <CustomSelect value={loc} onChange={setLoc} ariaLabel="Location" options={locations.map((l) => ({ label: l.title, value: l.id }))} />
            </div>
          )}
          <div className="gr-tones">
            {(Object.keys(REQUEST_TEMPLATES) as (keyof typeof REQUEST_TEMPLATES)[]).map((k) => (
              <button
                key={k}
                type="button"
                className={`gr-tone${tpl === k ? " on" : ""}`}
                onClick={() => {
                  setTpl(k);
                  setMsg(REQUEST_TEMPLATES[k].text);
                }}
              >
                <b>{REQUEST_TEMPLATES[k].label}</b>
              </button>
            ))}
          </div>
          <div className="field mt-12">
            <textarea rows={5} value={msg} maxLength={1000} onChange={(e) => setMsg(e.target.value)} aria-label="Message" />
            <FieldSuggest kind="review_ask" />
            <small className="gr-muted">
              {"{name}"}, {"{brand}"}, {"{location}"} and {"{link}"} are filled in for each customer.{!msg.includes("{link}") && <b className="gr-down"> Keep {"{link}"} in the message.</b>}
            </small>
          </div>

          <div className="gr-step mt-16">
            <span>3</span>
            <h3>When</h3>
          </div>
          <div className="gr-tones">
            {WHEN.map((w) => (
              <button key={w.id} type="button" className={`gr-tone${when === w.id ? " on" : ""}`} onClick={() => setWhen(w.id)}>
                <b>{w.label}</b>
                <small>{w.sub}</small>
              </button>
            ))}
          </div>
          <p className="gr-note">
            Only customers who allowed messages are counted. Everyone sees the same review page, happy or not: asking only happy customers is against Google&apos;s rules, and so is offering rewards for reviews.
          </p>
          {canEdit && (
            <div className="gr-compose-acts">
              <button type="button" className="btn btn-primary" disabled={busy || !sizes[aud] || !locations.length || !msg.includes("{link}")} onClick={send}>
                <Icon name="send" size={13} /> {busy ? "Saving…" : `Send to ${sizes[aud].toLocaleString("en-US")} customer${sizes[aud] === 1 ? "" : "s"}`}
              </button>
            </div>
          )}
          {!locations.length && <p className="gr-note">Add a location first (Locations &amp; QR) so the message has a review link.</p>}
        </div>

        <div className="gr-side">
          <div className="gr-wa">
            <div className="gr-wa-phone">
              <div className="gr-wa-top">
                <span className="gr-av">{brand.slice(0, 1).toUpperCase()}</span>
                <span>
                  <b>{brand}</b>
                  <small>WhatsApp Business</small>
                </span>
              </div>
              <div className="gr-wa-body">
                <div className="gr-wa-msg">
                  {preview.split("\n").map((line, i) => (
                    <p key={i}>{line.split(link).map((part, j, arr) => (j < arr.length - 1 ? [part, <u key={j}>{link}</u>] : part))}</p>
                  ))}
                  <small>10:02 ✓✓</small>
                </div>
              </div>
            </div>
            <p className="gr-muted gr-center">Preview for a customer called Sara</p>
          </div>
        </div>
      </div>

      <div className="card mt-16">
        <div className="gr-card-h">
          <h3>Review requests</h3>
        </div>
        {requests.length ? (
          <table className="gr-table">
            <thead>
              <tr>
                <th>Group</th>
                <th>Location</th>
                <th>When</th>
                <th>People</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id}>
                  <td>
                    <b>{AUDIENCES.find((a) => a.id === r.audience)?.title}</b>
                    <small>{ago(r.created_at, now)}</small>
                  </td>
                  <td>{(r.location_id && locName.get(r.location_id)) || "—"}</td>
                  <td>{WHEN.find((w) => w.id === r.send_when)?.label}</td>
                  <td>{r.recipients.toLocaleString("en-US")}</td>
                  <td>
                    <span className={`gr-chip ${r.status === "sent" ? "ok" : "gold"}`}>{STATUS[r.status]}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="gr-muted">No requests yet.</p>
        )}
        <p className="gr-note">WhatsApp sending switches on with WhatsApp messaging. Until then requests wait in the queue.</p>
      </div>
      {flashEl}
    </div>
  );
}
