"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { loadWaCampaignReport, resendWaCampaign } from "@/lib/actions/whatsapp";
import { describeFailure, formatPhone, type WaCampaign, type WaFailure, type WaRecipient, type WaRound } from "@/lib/whatsapp/types";
import { fmtWhen, rate } from "@/components/whatsapp/status";

function ago(iso: string | null): string {
  if (!iso) return "—";
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins < 60) return `${mins || 1} min ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 60 / 24)}d ago`;
}

function useReport(campaignId: string) {
  const [state, setState] = useState<{ loading: boolean; error?: string; recipients: WaRecipient[]; rounds: WaRound[]; total: number; delivered: number }>({ loading: true, recipients: [], rounds: [], total: 0, delivered: 0 });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    void loadWaCampaignReport(campaignId).then((res) => {
      if (!live) return;
      setState({ loading: false, error: res.error, recipients: res.recipients ?? [], rounds: res.rounds ?? [], total: res.total ?? 0, delivered: res.delivered ?? 0 });
    });
    return () => {
      live = false;
    };
  }, [campaignId, tick]);
  return { ...state, reload: () => setTick((t) => t + 1) };
}

/**
 * "Resend failed messages": every number whose last attempt failed, with the
 * reason, how many times it was tried and when. Remove any number (or a whole
 * reason group), then send again inside the same campaign.
 */
export function WaResendModal({ campaign, onClose, onDone }: { campaign: WaCampaign; onClose: () => void; onDone: (message: string) => void }) {
  const report = useReport(campaign.id);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [sending, startSending] = useTransition();
  // Kept in state so the "tried less than 24 hours ago" check doesn't read the clock during render.
  const [now] = useState(() => Date.now());

  const failed = useMemo(
    () =>
      report.recipients
        .filter((r) => (r.status === "failed" || r.status === "skipped") && !r.optedOut)
        .map((r) => ({ ...r, reason: describeFailure(r.error) }))
        .filter((r) => r.reason.resendable),
    [report.recipients],
  );
  const groups = useMemo(() => {
    const out = new Map<string, { reason: WaFailure; rows: typeof failed }>();
    for (const r of failed) {
      const g = out.get(r.reason.key) ?? { reason: r.reason, rows: [] };
      g.rows.push(r);
      out.set(r.reason.key, g);
    }
    return Array.from(out.values()).sort((a, b) => b.rows.length - a.rows.length);
  }, [failed]);
  const keep = failed.filter((r) => !removed.has(r.id));
  // WhatsApp's per-person limit: numbers tried less than 24 hours ago will very likely fail again.
  const tooSoon = keep.filter((r) => r.reason.waitHours && r.last_attempt_at && now - new Date(r.last_attempt_at).getTime() < r.reason.waitHours * 3_600_000).length;

  const toggle = (ids: string[], remove: boolean) =>
    setRemoved((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (remove) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  function send() {
    setError("");
    startSending(async () => {
      const res = await resendWaCampaign(campaign.id, keep.map((r) => r.id));
      if (res?.error) setError(res.error);
      else onDone(res?.success ?? "Resent.");
    });
  }

  return (
    <Modal open onClose={onClose} title="Resend failed messages" wide>
      <p className="wa-muted">
        {campaign.name} · delivery and read ticks update on the campaign as WhatsApp reports them.
      </p>
      {report.loading ? (
        <p className="wa-empty-line">Loading numbers…</p>
      ) : report.error ? (
        <div className="wa-notice err">{report.error}</div>
      ) : failed.length === 0 ? (
        <p className="wa-empty-line">Nothing to resend.</p>
      ) : (
        <>
          <div className="wa-reasons">
            {groups.map((g) => {
              const ids = g.rows.map((r) => r.id);
              const allRemoved = ids.every((id) => removed.has(id));
              return (
                <div className="wa-reason" key={g.reason.key}>
                  <div>
                    <b>
                      {g.reason.title} · {g.rows.length}
                    </b>
                    <small>{g.reason.tip}</small>
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => toggle(ids, !allRemoved)}>
                    {allRemoved ? "Keep all" : "Remove all"}
                  </button>
                </div>
              );
            })}
          </div>
          {tooSoon > 0 && (
            <p className="wa-window-closed">
              <Icon name="clock" size={14} />
              <span>
                WhatsApp limits marketing messages per person, so resending {tooSoon} of these now will probably fail again. Wait until 24 hours have passed, or remove them below.
              </span>
            </p>
          )}
          <div className="wa-table-scroll tall">
            <table className="dtable wa-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Number</th>
                  <th>Reason</th>
                  <th>Tried</th>
                  <th>Last attempt</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {failed.map((r) => {
                  const off = removed.has(r.id);
                  return (
                    <tr key={r.id} className={off ? "wa-row-off" : ""}>
                      <td>{r.contact_name || "Unnamed"}</td>
                      <td>{formatPhone(r.phone)}</td>
                      <td title={r.error ?? undefined}>{r.reason.title}</td>
                      <td>{r.attempt_count}×</td>
                      <td>{ago(r.last_attempt_at)}</td>
                      <td className="t-right">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => toggle([r.id], !off)}>
                          {off ? "Restore" : "Remove"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {error && <div className="wa-notice err">{error}</div>}
      <div className="wa-form-actions end">
        {removed.size > 0 && (
          <button type="button" className="wa-link-btn" onClick={() => setRemoved(new Set())}>
            {removed.size} removed · restore all
          </button>
        )}
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={sending}>
          Close
        </button>
        <button type="button" className="btn btn-gold" onClick={send} disabled={sending || keep.length === 0}>
          <Icon name="refresh" size={13} /> {sending ? "Resending…" : `Resend to ${keep.length} number${keep.length === 1 ? "" : "s"}`}
        </button>
      </div>
    </Modal>
  );
}

const ROUND_COLUMNS: { key: "attempted" | "sent" | "delivered" | "read" | "failed" | "skipped"; label: string }[] = [
  { key: "attempted", label: "Tried" },
  { key: "sent", label: "Sent" },
  { key: "delivered", label: "Delivered" },
  { key: "read", label: "Read" },
  { key: "failed", label: "Failed" },
  { key: "skipped", label: "Skipped" },
];

/**
 * Campaign "Summary": the first send and every resend as its own round (when,
 * who, how many tried / sent / delivered / read / failed and why), plus how
 * delivery grew round by round.
 */
export function WaSummaryModal({ campaign, onClose }: { campaign: WaCampaign; onClose: () => void }) {
  const report = useReport(campaign.id);
  const growth = report.rounds.map((r, i) => ({ label: r.kind === "initial" ? "First send" : `Resend ${r.round_no - 1}`, total: report.rounds.slice(0, i + 1).reduce((sum, x) => sum + x.delivered, 0) }));

  return (
    <Modal open onClose={onClose} title="Campaign summary" wide>
      <div className="wa-card-head">
        <p className="wa-muted">
          {campaign.name} · {report.total} recipient{report.total === 1 ? "" : "s"}
        </p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={report.reload} disabled={report.loading}>
          <Icon name="refresh" size={12} /> Refresh
        </button>
      </div>
      {report.loading ? (
        <p className="wa-empty-line">Loading summary…</p>
      ) : report.error ? (
        <div className="wa-notice err">{report.error}</div>
      ) : report.rounds.length === 0 ? (
        <p className="wa-empty-line">This campaign hasn&apos;t been sent yet.</p>
      ) : (
        <>
          <section className="wa-growth">
            <b>Delivered so far</b>
            <strong>
              {report.delivered} of {report.total} · {rate(report.delivered, report.total)}
            </strong>
            <div className="wa-growth-bars">
              {growth.map((g, i) => (
                <div key={i} title={`${g.label}: ${g.total} delivered in total`}>
                  <span className="wa-bar">
                    <i style={{ width: `${report.total ? Math.max(2, (g.total / report.total) * 100) : 0}%` }} />
                  </span>
                  <small>
                    {g.label} · {g.total}
                  </small>
                </div>
              ))}
            </div>
          </section>
          {report.rounds.map((r) => (
            <section className="wa-round" key={r.id}>
              <div className="wa-card-head">
                <b>
                  {r.kind === "initial" ? "Round 1 · First send" : `Resend ${r.round_no - 1}`}
                  {!r.finished_at && " · sending…"}
                </b>
                <small className="wa-muted">
                  {fmtWhen(r.started_at)}
                  {r.triggeredBy ? ` by ${r.triggeredBy}` : ""}
                </small>
              </div>
              <div className="wa-detail-grid">
                {ROUND_COLUMNS.map((col) => (
                  <div key={col.key}>
                    <small>{col.label}</small>
                    <b>{r[col.key]}</b>
                  </div>
                ))}
              </div>
              {r.errors.length > 0 && <p className="wa-muted wa-small">Errors: {r.errors.map((e) => `${e.title} (${e.count})`).join(" · ")}</p>}
            </section>
          ))}
          <p className="wa-muted wa-small">Delivered and read update live as WhatsApp reports them.</p>
        </>
      )}
    </Modal>
  );
}

/** Why Resend is on or off for a campaign, in the words shown on the button. */
export function resendState(c: WaCampaign): { enabled: boolean; why: string; count: number } {
  const finished = c.status === "sent" || c.status === "failed";
  const allDelivered = c.stats.total > 0 && c.stats.delivered >= c.stats.total;
  const count = c.stats.failed + c.stats.skipped;
  const enabled = finished && !allDelivered && count > 0;
  const why = !finished
    ? c.status === "sending"
      ? "Still sending…"
      : "Available after the campaign is sent"
    : allDelivered
      ? "Delivered to everyone: nothing to resend"
      : !count
        ? "Nothing failed: waiting for delivery reports"
        : `Resend to ${count} number${count === 1 ? "" : "s"} that failed`;
  return { enabled, why, count };
}
