"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { sendComeback } from "@/lib/actions/loyalty";
import { initials } from "@/lib/loyalty/types";
import { useFlash } from "@/components/wifi/useFlash";

export interface LeavingRow {
  id: string;
  name: string;
  gap: number;
  away: number;
  sent: boolean;
}

/** Members who used to come often and are now much later than usual, with a one-click comeback code. */
export function LeavingList({ rows, canEdit, banner = false }: { rows: LeavingRow[]; canEdit: boolean; banner?: boolean }) {
  const router = useRouter();
  const [flash, flashEl] = useFlash();
  const [busy, start] = useTransition();
  const left = rows.filter((r) => !r.sent);
  const send = (ids: string[]) =>
    start(async () => {
      const r = await sendComeback(ids);
      if (r.ok) {
        flash(r.message ?? "Sent");
        router.refresh();
      } else flash(r.error, "bad");
    });

  if (banner) {
    if (!rows.length) return null;
    return (
      <div className="ly-banner">
        <span className="wf-tile">
          <Icon name="warning" size={16} />
        </span>
        <div>
          <b>
            {rows.length} member{rows.length === 1 ? "" : "s"} may be leaving
          </b>
          <small>
            {rows
              .slice(0, 4)
              .map((r) => r.name.split(" ")[0])
              .join(", ")}
            {rows.length > 4 ? ` and ${rows.length - 4} more` : ""} used to come often and haven&apos;t been back for a while.
          </small>
        </div>
        {canEdit && left.length > 0 ? (
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => send(left.map((r) => r.id))}>
            <Icon name="send" size={13} /> Give them 20% off
          </button>
        ) : (
          <span className="badge badge-success">Comeback codes given</span>
        )}
        {flashEl}
      </div>
    );
  }

  return (
    <div className="card wf-card">
      <div className="wf-card-h">
        <div>
          <h3>May be leaving</h3>
          <p>Used to come often, now much later than usual</p>
        </div>
        {canEdit && left.length > 1 && (
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => send(left.map((r) => r.id))}>
            <Icon name="send" size={13} /> Give all {left.length} a code
          </button>
        )}
      </div>
      <div className="wf-list">
        {rows.length === 0 && <div className="wf-empty">Nobody looks like they&apos;re leaving.</div>}
        {rows.slice(0, 6).map((r) => (
          <div className="wf-row" key={r.id}>
            <span className="wf-av">{initials(r.name)}</span>
            <span className="wf-row-main">
              <b>{r.name}</b>
              <small>
                Usually every {Math.round(r.gap)} days · last visit {Math.round(r.away)} days ago
              </small>
            </span>
            {r.sent ? (
              <span className="badge badge-success">Code given</span>
            ) : (
              canEdit && (
                <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => send([r.id])}>
                  20% off
                </button>
              )
            )}
          </div>
        ))}
      </div>
      <p className="wf-note">The code goes on their wallet card. Sending it by WhatsApp comes with the WhatsApp connection.</p>
      {flashEl}
    </div>
  );
}
