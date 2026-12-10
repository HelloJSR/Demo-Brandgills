"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { cancelWaCampaign, continueWaCampaign, deleteWaCampaign, openWaConversation } from "@/lib/actions/whatsapp";
import type { WaCampaignDetail as Detail } from "@/lib/whatsapp/data";
import { WA_FREQUENCY_CAPS, describeFailure, formatPhone, renderTemplate, type WaCampaign, type WaRecipient } from "@/lib/whatsapp/types";
import { WaBubble, WaPhone } from "@/components/whatsapp/WaBubble";
import { CAMPAIGN_STATUS, RECIPIENT_STATUS, fmtWhen, rate } from "@/components/whatsapp/status";
import { WaResendModal, WaSummaryModal, resendState } from "@/components/whatsapp/WaCampaignModals";

const DEFAULT_BASE = "/brand/marketing/whatsapp/campaigns";

const SERIES: { key: "sent" | "delivered" | "read" | "replied"; label: string; color: string }[] = [
  { key: "sent", label: "Messages sent", color: "var(--color-gold)" },
  { key: "delivered", label: "Messages delivered", color: "var(--color-success)" },
  { key: "read", label: "Messages read", color: "var(--color-info)" },
  { key: "replied", label: "Replies", color: "#9b7be0" },
];
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA");
const dayLabel = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** One y-axis, thin lines, one point per day. */
function TrendChart({ days }: { days: { key: string; sent: number; delivered: number; read: number; replied: number }[] }) {
  const W = 640;
  const H = 190;
  const pad = { l: 34, r: 12, t: 10, b: 24 };
  const max = Math.max(1, ...days.flatMap((d) => [d.sent, d.delivered, d.read, d.replied]));
  const top = Math.ceil(max / 4) * 4 || 4;
  const x = (i: number) => (days.length === 1 ? (pad.l + W - pad.r) / 2 : pad.l + (i / (days.length - 1)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - v / top) * (H - pad.t - pad.b);
  const every = Math.max(1, Math.ceil(days.length / 6));
  return (
    <svg className="wa-trend" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Campaign performance by day">
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <g key={f}>
          <line x1={pad.l} x2={W - pad.r} y1={y(top * f)} y2={y(top * f)} className="grid" />
          <text x={pad.l - 6} y={y(top * f) + 3} textAnchor="end">
            {Math.round(top * f)}
          </text>
        </g>
      ))}
      {days.map((d, i) =>
        i % every === 0 || i === days.length - 1 ? (
          <text key={d.key} x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === days.length - 1 ? "end" : "middle"}>
            {dayLabel(d.key)}
          </text>
        ) : null,
      )}
      {SERIES.map((s) => (
        <g key={s.key} style={{ color: s.color }}>
          {days.length > 1 && <polyline points={days.map((d, i) => `${x(i)},${y(d[s.key])}`).join(" ")} />}
          {days.map((d, i) => (
            <circle key={d.key} cx={x(i)} cy={y(d[s.key])} r={3}>
              <title>{`${dayLabel(d.key)} · ${s.label}: ${d[s.key]}`}</title>
            </circle>
          ))}
        </g>
      ))}
    </svg>
  );
}

const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;

/** When people read, across all the brand's campaigns. */
function BestTimeCard({ readTimes }: { readTimes: string[] }) {
  const hours = useMemo(() => {
    const counts = Array.from({ length: 24 }, () => 0);
    for (const iso of readTimes) counts[new Date(iso).getHours()]++;
    return counts;
  }, [readTimes]);
  const peak = Math.max(...hours);
  const best = hours.indexOf(peak);
  return (
    <section className="wa-card">
      <div className="wa-card-head">
        <h3>
          <Icon name="clock" size={14} /> Best time to send
        </h3>
        {readTimes.length >= 20 && (
          <span className="wa-muted">
            Most reads around <b>{hourLabel(best)}</b>
          </span>
        )}
      </div>
      {readTimes.length < 20 ? (
        <p className="wa-empty-line">Not enough reads yet. This fills in after a few campaigns.</p>
      ) : (
        <div className="wa-hours" role="img" aria-label="Reads by hour of day">
          {hours.map((n, h) => (
            <div key={h} title={`${hourLabel(h)}: ${n} reads`} className={h === best ? "best" : ""}>
              <i style={{ height: `${Math.max(3, (n / peak) * 100)}%` }} />
              {h % 3 === 0 && <small>{hourLabel(h)}</small>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

type View = "all" | WaRecipient["status"] | "replied" | "clicked";
const VIEWS: { key: View; label: string }[] = [
  { key: "all", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "sent", label: "Sent" },
  { key: "delivered", label: "Delivered" },
  { key: "read", label: "Read" },
  { key: "replied", label: "Replied" },
  { key: "clicked", label: "Clicked" },
  { key: "failed", label: "Failed" },
  { key: "skipped", label: "Skipped" },
];

export function WaCampaignDetail({
  detail,
  live,
  businessName,
  base: BASE = DEFAULT_BASE,
}: {
  detail: Detail;
  live: boolean;
  businessName: string;
  /** Where the campaigns live: WhatsApp Marketing, or AI Content Studio → Messaging. */
  base?: string;
}) {
  const { campaign, template, recipients, clicks, sibling } = detail;
  const router = useRouter();
  const s = campaign.stats;
  const st = CAMPAIGN_STATUS[campaign.status];
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, startBusy] = useTransition();
  const [resendOpen, setResendOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [view, setView] = useState<View>("all");
  const [search, setSearch] = useState("");
  const [confirm, confirmNode] = useConfirm();
  const resend = resendState(campaign);

  // Numbers nobody has tried yet: a large campaign goes out batch by batch.
  const waiting = recipients.filter((r) => r.status === "pending" && !r.last_attempt_at).length;
  const running = campaign.status === "sending";
  const continuing = useRef(false);
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => {
      if (document.visibilityState !== "visible" || continuing.current) return;
      if (waiting === 0) return router.refresh();
      continuing.current = true;
      void continueWaCampaign(campaign.id).finally(() => {
        continuing.current = false;
        router.refresh();
      });
    }, 6_000);
    return () => window.clearInterval(t);
  }, [running, waiting, campaign.id, router]);

  const flash = (res: { error?: string; success?: string } | undefined) => {
    if (res?.error) setNotice({ ok: false, text: res.error });
    else if (res?.success) setNotice({ ok: true, text: res.success });
    router.refresh();
  };

  async function cancel() {
    if (!(await confirm({ title: "Cancel campaign", message: `Cancel "${campaign.name}"? Numbers not sent yet will not be messaged.`, confirmLabel: "Cancel campaign", cancelLabel: "Keep it", tone: "danger" }))) return;
    startBusy(async () => flash(await cancelWaCampaign(campaign.id)));
  }
  async function remove() {
    if (!(await confirm({ title: "Delete campaign", message: `Delete campaign "${campaign.name}"? This cannot be undone.`, confirmLabel: "Delete", tone: "danger" }))) return;
    startBusy(async () => {
      const res = await deleteWaCampaign(campaign.id);
      if (res?.error) setNotice({ ok: false, text: res.error });
      else router.push(BASE);
    });
  }
  function openChat(contactId: string | null) {
    if (!contactId) return;
    startBusy(async () => {
      const res = await openWaConversation(contactId);
      if (res.id) router.push(`/brand/marketing/whatsapp/inbox?c=${res.id}`);
      else setNotice({ ok: false, text: res.error ?? "Could not open the chat." });
    });
  }

  // Per-day series for the trend chart, from the recipient rows.
  const days = useMemo(() => {
    const map = new Map<string, { key: string; sent: number; delivered: number; read: number; replied: number }>();
    const bump = (iso: string | null, field: "sent" | "delivered" | "read" | "replied") => {
      if (!iso) return;
      const key = dayKey(iso);
      const d = map.get(key) ?? { key, sent: 0, delivered: 0, read: 0, replied: 0 };
      d[field]++;
      map.set(key, d);
    };
    for (const r of recipients) {
      bump(r.sent_at, "sent");
      bump(r.delivered_at ?? (r.status === "delivered" || r.status === "read" ? r.sent_at : null), "delivered");
      bump(r.read_at ?? (r.status === "read" ? r.sent_at : null), "read");
      bump(r.replied_at, "replied");
    }
    return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [recipients]);

  const failures = useMemo(() => {
    const out = new Map<string, { title: string; tip: string; count: number }>();
    for (const r of recipients) {
      if (r.status !== "failed" && r.status !== "skipped") continue;
      const f = describeFailure(r.error);
      const g = out.get(f.title) ?? { title: f.title, tip: f.tip, count: 0 };
      g.count++;
      out.set(f.title, g);
    }
    return Array.from(out.values()).sort((a, b) => b.count - a.count);
  }, [recipients]);

  // One row per template button, plus any tapped reply that isn't on the template.
  const buttonRows = useMemo(() => {
    const rows = (template?.buttons ?? []).map((b, index) => ({ index, text: b.text, type: b.type, tracked: !!b.tracked, clicks: [] as typeof clicks }));
    for (const c of clicks) {
      const row = rows.find((r) => (c.kind === "link" ? r.index === c.button_index : r.type === "quick_reply" && r.text.toLowerCase() === c.button_text.toLowerCase()));
      if (row) row.clicks.push(c);
      else rows.push({ index: rows.length, text: c.button_text, type: "quick_reply", tracked: false, clicks: [c] });
    }
    return rows;
  }, [template, clicks]);
  const clickers = useMemo(() => new Set(clicks.map((c) => c.phone).filter(Boolean)), [clicks]);

  const needle = search.trim().toLowerCase();
  const shown = recipients.filter((r) => {
    if (view === "replied" ? !r.replied : view === "clicked" ? !clickers.has(r.phone) : view !== "all" && r.status !== view) return false;
    return !needle || (r.contact_name ?? "").toLowerCase().includes(needle) || r.phone.includes(needle.replace(/\D/g, "") || needle);
  });
  const count = (key: View) => (key === "all" ? recipients.length : key === "replied" ? recipients.filter((r) => r.replied).length : key === "clicked" ? recipients.filter((r) => clickers.has(r.phone)).length : recipients.filter((r) => r.status === key).length);
  // A follow-up never goes to people who opted out, failed or were skipped.
  const followUp = shown.filter((r) => r.contact_id && !r.optedOut && r.status !== "failed" && r.status !== "skipped").length;

  const tiles: { label: string; value: string; note: string; icon: IconName }[] = [
    { label: "Recipients", value: String(s.total || campaign.total), note: s.pending ? `${s.pending} pending` : "in this campaign", icon: "users" },
    { label: "Messages sent", value: String(s.sent), note: `${rate(s.sent, s.total)} of recipients`, icon: "send" },
    { label: "Messages delivered", value: String(s.delivered), note: `${rate(s.delivered, s.sent)} of sent`, icon: "checkCircle" },
    { label: "Messages read", value: String(s.read), note: `${rate(s.read, s.delivered)} of delivered`, icon: "eye" },
    { label: "Unique replies", value: String(s.replied), note: `${rate(s.replied, s.delivered)} of delivered`, icon: "reply" },
    { label: "Button clicks", value: String(s.clicks), note: `${s.clickers} ${s.clickers === 1 ? "person" : "people"}`, icon: "target" },
    { label: "Failed", value: String(s.failed), note: s.skipped ? `+${s.skipped} skipped` : "not delivered", icon: "warning" },
  ];

  const sample = recipients[0] ? { name: recipients[0].contact_name, phone: recipients[0].phone } : { name: "Aditi", phone: "919876543210" };
  const ab = sibling ? ([campaign, sibling] as WaCampaign[]).sort((a, b) => (a.ab_variant ?? "").localeCompare(b.ab_variant ?? "")) : null;
  const score = (c: WaCampaign) => (c.stats.delivered ? c.stats.clickers / c.stats.delivered : 0) * 1000 + (c.stats.delivered ? c.stats.read / c.stats.delivered : 0);
  const leader = ab && score(ab[0]) !== score(ab[1]) ? (score(ab[0]) > score(ab[1]) ? ab[0].id : ab[1].id) : null;

  return (
    <div className="wa-page wa-campaign-detail">
      {confirmNode}
      <Link href={BASE} className="wa-back-link wa-no-print">
        <Icon name="chevronLeft" size={14} /> Back to Campaigns
      </Link>

      <header className="wa-detail-head">
        <div>
          <h2>
            {campaign.name} <span className={`badge badge-${st.tone}`}>{st.label}</span>
          </h2>
          <p className="wa-muted">
            {campaign.description || `Template ${campaign.templateName}`} · created {fmtWhen(campaign.created_at)}
            {campaign.createdByName ? ` by ${campaign.createdByName}` : ""}
          </p>
        </div>
        <div className="wa-toolbar-actions wa-no-print">
          {(campaign.status === "draft" || campaign.status === "scheduled") && (
            <button type="button" className="btn btn-gold" disabled={busy} onClick={() => startBusy(async () => flash(await continueWaCampaign(campaign.id)))}>
              <Icon name="send" size={13} /> {campaign.status === "scheduled" ? "Send now" : "Launch"}
            </button>
          )}
          {running && waiting > 0 && (
            <button type="button" className="btn btn-gold" disabled={busy} onClick={() => startBusy(async () => flash(await continueWaCampaign(campaign.id)))}>
              <Icon name="play" size={13} /> Resume ({waiting} left)
            </button>
          )}
          <button type="button" className="btn btn-secondary" disabled={!resend.enabled} title={resend.why} onClick={() => setResendOpen(true)}>
            <Icon name="refresh" size={13} /> Resend{resend.enabled ? ` (${resend.count})` : ""}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setSummaryOpen(true)} disabled={campaign.status === "draft" || campaign.status === "scheduled"}>
            <Icon name="reports" size={13} /> Summary
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => window.print()} title="Save this campaign report as PDF">
            <Icon name="download" size={13} /> Download report
          </button>
          {(campaign.status === "scheduled" || running) && (
            <button type="button" className="btn btn-secondary wa-danger" disabled={busy} onClick={() => void cancel()}>
              Cancel Campaign
            </button>
          )}
          {!running && campaign.status !== "scheduled" && (
            <button type="button" className="btn btn-secondary wa-danger" disabled={busy} onClick={() => void remove()}>
              <Icon name="trash" size={13} /> Delete
            </button>
          )}
        </div>
      </header>

      {notice && <div className={`wa-notice ${notice.ok ? "ok" : "err"}`}>{notice.text}</div>}
      {campaign.last_error && <div className="wa-notice err">{campaign.last_error}</div>}
      {running && (
        <p className="wa-banner">
          <Icon name="info" size={14} />
          <span>{waiting > 0 ? `Sending in batches: ${waiting} number${waiting === 1 ? "" : "s"} still to go. Keep this page open and it continues by itself.` : "All messages are handed to WhatsApp. Delivery and read ticks arrive over the next minutes."}</span>
        </p>
      )}
      {!live && s.pending > 0 && <p className="wa-muted wa-small">Test mode: {s.pending} message{s.pending === 1 ? " is" : "s are"} queued (Pending) and will go out once BrandGills&apos; WhatsApp line is connected.</p>}

      <div className="wa-kpis">
        {tiles.map((k) => (
          <div className="wa-kpi" key={k.label}>
            <span className="wa-kpi-ic">
              <Icon name={k.icon} size={15} />
            </span>
            <small>{k.label}</small>
            <b>{k.value}</b>
            <em>{k.note}</em>
          </div>
        ))}
      </div>

      {ab && (
        <section className="wa-card">
          <div className="wa-card-head">
            <h3>
              <Icon name="target" size={14} /> A/B test
            </h3>
            {ab.every((c) => c.stats.delivered < 30) && <span className="wa-muted">small sample: treat as a hint</span>}
          </div>
          <div className="wa-table-scroll">
            <table className="dtable wa-table">
              <thead>
                <tr>
                  <th>Variant</th>
                  <th>Template</th>
                  <th>Recipients</th>
                  <th>Delivered</th>
                  <th>Read</th>
                  <th>Clicked</th>
                  <th>Replied</th>
                </tr>
              </thead>
              <tbody>
                {ab.map((c) => (
                  <tr key={c.id} className={c.id === campaign.id ? "wa-row-current" : ""} onClick={() => c.id !== campaign.id && router.push(`${BASE}/${c.id}`)}>
                    <td>
                      <b>{c.ab_variant}</b> {leader === c.id && <span className="badge badge-success">LEADING</span>}
                    </td>
                    <td>{c.templateName}</td>
                    <td>{c.stats.total}</td>
                    <td>{rate(c.stats.delivered, c.stats.sent)}</td>
                    <td>{rate(c.stats.read, c.stats.delivered)}</td>
                    <td>{rate(c.stats.clickers, c.stats.delivered)}</td>
                    <td>{rate(c.stats.replied, c.stats.delivered)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="wa-muted wa-small">Leading = higher click rate (then read rate). Click a row to open that variant.</p>
        </section>
      )}

      <div className="wa-grid-side">
        <div className="wa-stack">
          <section className="wa-card">
            <div className="wa-card-head">
              <h3>Performance</h3>
              <span className="wa-legend">
                {SERIES.map((x) => (
                  <span key={x.key}>
                    <i style={{ background: x.color }} /> {x.label}
                  </span>
                ))}
              </span>
            </div>
            {days.length === 0 ? <p className="wa-empty-line">The trend appears once messages are sent.</p> : <TrendChart days={days} />}
            <ul className="wa-funnel">
              {[
                { label: "Sent", value: s.sent, of: s.total },
                { label: "Delivered", value: s.delivered, of: s.sent },
                { label: "Read", value: s.read, of: s.delivered },
                { label: "Replied", value: s.replied, of: s.delivered },
              ].map((f) => (
                <li key={f.label}>
                  <span>{f.label}</span>
                  <div className="wa-bar">
                    <i style={{ width: `${f.of ? Math.max(2, (f.value / f.of) * 100) : 0}%` }} />
                  </div>
                  <b>{f.value}</b>
                  <em>{rate(f.value, f.of)}</em>
                </li>
              ))}
            </ul>
          </section>

          <section className="wa-card">
            <div className="wa-card-head">
              <h3>Button clicks</h3>
              <span className="wa-muted">
                {s.clicks} click{s.clicks === 1 ? "" : "s"} by {s.clickers} {s.clickers === 1 ? "person" : "people"}
              </span>
            </div>
            {buttonRows.length === 0 ? (
              <p className="wa-empty-line">This template has no buttons.</p>
            ) : (
              <div className="wa-buttons-report">
                {buttonRows.map((b) => {
                  const trackable = b.type === "quick_reply" || b.tracked;
                  return (
                    <details key={`${b.index}-${b.text}`} open={b.clicks.length > 0 && b.clicks.length <= 8}>
                      <summary>
                        <span>
                          <b>{b.text}</b>
                          <small>{b.type === "quick_reply" ? "Quick reply" : b.type === "url" ? "Website click" : b.type === "phone" ? "Call" : "Copy code"}</small>
                          {b.tracked && <span className="wa-pill gold">TRACKED</span>}
                        </span>
                        <strong>{trackable ? b.clicks.length : "—"}</strong>
                      </summary>
                      {!trackable ? (
                        <p className="wa-muted wa-small">Not tracked. WhatsApp doesn&apos;t report who taps this kind of button{b.type === "url" ? '; switch on "Track who clicks" when you create the template' : ""}.</p>
                      ) : b.clicks.length === 0 ? (
                        <p className="wa-muted wa-small">No clicks yet</p>
                      ) : (
                        <ul>
                          {b.clicks.slice(0, 200).map((c) => (
                            <li key={c.id}>
                              <span>
                                <b>{c.name || (c.phone ? formatPhone(c.phone) : "Someone")}</b>
                                <small>{fmtWhen(c.clicked_at)}</small>
                              </span>
                              {c.conversation_id && (
                                <Link href={`/brand/marketing/whatsapp/inbox?c=${c.conversation_id}`} className="wa-link-btn">
                                  Open chat <Icon name="arrowRight" size={11} />
                                </Link>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </details>
                  );
                })}
              </div>
            )}
          </section>

          {failures.length > 0 && (
            <section className="wa-card">
              <div className="wa-card-head">
                <h3>
                  <Icon name="warning" size={14} /> Why some messages didn&apos;t go
                </h3>
                <span className="wa-muted">
                  {s.failed + s.skipped} {s.failed + s.skipped === 1 ? "person" : "people"}
                </span>
              </div>
              <div className="wa-reasons">
                {failures.map((f) => (
                  <div className="wa-reason" key={f.title}>
                    <div>
                      <b>{f.title}</b>
                      <small>{f.tip}</small>
                    </div>
                    <strong>{f.count}</strong>
                  </div>
                ))}
              </div>
            </section>
          )}

          <BestTimeCard readTimes={detail.readTimes} />
        </div>

        <div className="wa-stack">
          <section className="wa-card">
            <h3>Details</h3>
            <dl className="wa-facts">
              <div>
                <dt>Template</dt>
                <dd>{campaign.templateName}</dd>
              </div>
              <div>
                <dt>Audience</dt>
                <dd>{campaign.audience.label || (campaign.audience.tags?.length ? campaign.audience.tags.join(", ") : "All contacts")}</dd>
              </div>
              {campaign.scheduled_at && (
                <div>
                  <dt>Scheduled for</dt>
                  <dd>{fmtWhen(campaign.scheduled_at)}</dd>
                </div>
              )}
              <div>
                <dt>Started</dt>
                <dd>{fmtWhen(campaign.started_at)}</dd>
              </div>
              <div>
                <dt>Completed</dt>
                <dd>{fmtWhen(campaign.sent_at)}</dd>
              </div>
              <div>
                <dt>Frequency cap</dt>
                <dd>{WA_FREQUENCY_CAPS.find((f) => f.value === (campaign.frequency_cap_hours ?? 0))?.label ?? "Off"}</dd>
              </div>
              {campaign.resend_count > 0 && (
                <div>
                  <dt>Resends</dt>
                  <dd>{campaign.resend_count}</dd>
                </div>
              )}
            </dl>
          </section>
          <section className="wa-card">
            <h3>Your template</h3>
            {template ? (
              <WaPhone title={businessName}>
                <WaBubble
                  direction="in"
                  headerType={template.header_type}
                  header={template.header_type === "text" ? (template.header_text ?? "").replace(/\{\{\s*1\s*\}\}/, campaign.header_value || "{{1}}") : null}
                  headerMedia={template.header_type === "image" ? campaign.header_value || template.header_media_url : null}
                  body={renderTemplate(template.body, campaign.variables, sample)}
                  footer={template.footer}
                  buttons={template.buttons}
                />
              </WaPhone>
            ) : (
              <p className="wa-empty-line">Template not found</p>
            )}
          </section>
        </div>
      </div>

      <section className="wa-card wa-card-flush">
        <div className="wa-filters">
          <h3>Recipients</h3>
          <label className="wa-search">
            <Icon name="search" size={14} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or number" aria-label="Search recipients" />
          </label>
          <span className="wa-no-print wa-toolbar-actions">
            <ExportCsvButton
              filename={`${campaign.name.replace(/[^\w-]+/g, "_")}_recipients.csv`}
              headers={["Name", "Number", "Status", "Sent", "Delivered", "Read", "Replied", "Attempts", "Reason"]}
              rows={shown.map((r) => [r.contact_name ?? "", `+${r.phone}`, RECIPIENT_STATUS[r.status].label, r.sent_at ?? "", r.delivered_at ?? "", r.read_at ?? "", r.replied ? "Yes" : "No", r.attempt_count, r.error ?? ""])}
            />
            {followUp > 0 ? (
              <Link href={`${BASE}/new?from=${campaign.id}&view=${view}`} className="btn btn-gold btn-sm" title="A new campaign to exactly the people in this view">
                <Icon name="send" size={12} /> Follow up ({followUp})
              </Link>
            ) : (
              <button type="button" className="btn btn-gold btn-sm" disabled title="Nobody in this view can be messaged">
                <Icon name="send" size={12} /> Follow up
              </button>
            )}
          </span>
        </div>
        <div className="wa-pills-row pad wa-no-print">
          {VIEWS.map((v) => (
            <button key={v.key} type="button" className={`wa-pill-btn${view === v.key ? " on" : ""}`} onClick={() => setView(v.key)}>
              {v.label} ({count(v.key)})
            </button>
          ))}
        </div>
        <div className="wa-table-scroll tall">
          <table className="dtable wa-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Number</th>
                <th>Status</th>
                <th>Sent</th>
                <th>Read</th>
                <th>Replied</th>
                <th>Reason</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, 1000).map((r) => {
                const rs = RECIPIENT_STATUS[r.status];
                return (
                  <tr key={r.id}>
                    <td>
                      {r.contact_name || "Unnamed"} {r.optedOut && <span className="badge badge-neutral" title="Won't get future campaigns">Opted out</span>}
                    </td>
                    <td>{formatPhone(r.phone)}</td>
                    <td>
                      <span className={`badge badge-${rs.tone}`}>{rs.label}</span>
                    </td>
                    <td>{fmtWhen(r.sent_at)}</td>
                    <td>{fmtWhen(r.read_at)}</td>
                    <td>{r.replied ? fmtWhen(r.replied_at) : "—"}</td>
                    <td title={r.error ?? undefined}>{r.error ? describeFailure(r.error).title : "—"}</td>
                    <td className="t-right wa-no-print">
                      {r.contact_id && (
                        <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => openChat(r.contact_id)}>
                          <Icon name="chat" size={12} /> Chat
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={8} className="wa-empty-line">
                    No recipients match this view.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {shown.length > 1000 && <p className="wa-muted wa-small pad">Showing the first 1,000 of {shown.length}. Export the CSV for the full list.</p>}
      </section>

      {resendOpen && (
        <WaResendModal
          campaign={campaign}
          onClose={() => setResendOpen(false)}
          onDone={(text) => {
            setResendOpen(false);
            setNotice({ ok: true, text });
            router.refresh();
          }}
        />
      )}
      {summaryOpen && <WaSummaryModal campaign={campaign} onClose={() => setSummaryOpen(false)} />}
    </div>
  );
}
