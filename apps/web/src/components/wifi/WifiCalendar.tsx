"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { addWifiReminder, deleteWifiReminder } from "@/lib/actions/wifi";
import { WIFI_BASE } from "@/lib/wifi/types";
import { useFlash, useWifiHref } from "@/components/wifi/useFlash";

export interface CalEvent {
  kind: "birthday" | "reminder" | "busy";
  text: string;
  sub: string;
  id?: string;
}
export interface CalCell {
  key: string;
  day: number;
  out: boolean;
  visits: number;
  events: CalEvent[];
}
const ICON: Record<CalEvent["kind"], IconName> = { birthday: "heart", reminder: "bell", busy: "trendUp" };

export function WifiCalendar({
  monthLabel,
  prev,
  next,
  thisMonth,
  todayKey,
  cells,
  canEdit,
}: {
  monthLabel: string;
  prev: string;
  next: string;
  thisMonth: string;
  todayKey: string;
  cells: CalCell[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const href = useWifiHref();
  const [flash, flashEl] = useFlash();
  const inMonth = cells.filter((c) => !c.out);
  const [sel, setSel] = useState(() => inMonth.find((c) => c.key === todayKey)?.key ?? inMonth[0]?.key ?? todayKey);
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState("");
  const [date, setDate] = useState(sel);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const cell = cells.find((c) => c.key === sel);
  const selDate = new Date(`${sel}T00:00:00Z`);

  return (
    <div className="wf-cal">
      <div className="card wf-card">
        <div className="wf-card-h">
          <div>
            <h3>{monthLabel}</h3>
            <p>Birthdays, reminders and visits</p>
          </div>
          <div className="wf-cal-nav">
            <Link href={href(`${WIFI_BASE}/calendar?m=${prev}`)} className="icon-btn" aria-label="Previous month">
              <Icon name="chevronLeft" size={16} />
            </Link>
            <Link href={href(`${WIFI_BASE}/calendar?m=${thisMonth}`)} className="btn btn-secondary btn-sm">
              Today
            </Link>
            <Link href={href(`${WIFI_BASE}/calendar?m=${next}`)} className="icon-btn" aria-label="Next month">
              <Icon name="chevronRight" size={16} />
            </Link>
          </div>
        </div>
        <div className="wf-month">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
            <span className="wf-dn" key={d}>
              {d}
            </span>
          ))}
          {cells.map((c) => (
            <button
              type="button"
              key={c.key}
              disabled={c.out}
              className={`wf-day${c.out ? " out" : ""}${c.key === todayKey ? " today" : ""}${c.key === sel ? " sel" : ""}${c.events.length ? " has" : ""}`}
              onClick={() => {
                setSel(c.key);
                setDate(c.key);
              }}
              aria-label={`${c.day}${c.events.length ? `, ${c.events.length} item${c.events.length === 1 ? "" : "s"}` : ""}`}
            >
              <span className="n">{c.day}</span>
              {c.events.slice(0, 2).map((e, i) => (
                <span key={i} className={`wf-chip ${e.kind}`}>
                  {e.text}
                </span>
              ))}
              {c.events.length > 2 && <span className="wf-chip">+{c.events.length - 2} more</span>}
              {c.visits > 0 && <span className="wf-dv">{c.visits} visit{c.visits === 1 ? "" : "s"}</span>}
            </button>
          ))}
        </div>
      </div>

      <div className="card wf-card">
        <div className="wf-card-h">
          <div>
            <h3>{selDate.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</h3>
            <p>
              {cell?.events.length ? `${cell.events.length} item${cell.events.length === 1 ? "" : "s"}` : "Nothing planned"}
              {cell?.visits ? ` · ${cell.visits} WiFi visit${cell.visits === 1 ? "" : "s"}` : ""}
            </p>
          </div>
        </div>
        <div className="wf-list">
          {!cell?.events.length && <div className="wf-empty">No birthdays or reminders on this day.</div>}
          {cell?.events.map((e, i) => (
            <div className="wf-row" key={i}>
              <span className={`wf-tile ${e.kind}`}>
                <Icon name={ICON[e.kind]} size={15} />
              </span>
              <span className="wf-row-main">
                <b>{e.text}</b>
                <small>{e.sub}</small>
              </span>
              {e.id && canEdit && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Delete reminder"
                  disabled={busy}
                  onClick={() =>
                    start(async () => {
                      const r = await deleteWifiReminder(e.id!);
                      if (r.ok) {
                        flash(r.message ?? "Deleted");
                        router.refresh();
                      } else flash(r.error, "bad");
                    })
                  }
                >
                  <Icon name="trash" size={14} />
                </button>
              )}
            </div>
          ))}
        </div>
        {canEdit && (
          <button
            type="button"
            className="btn btn-secondary btn-block"
            onClick={() => {
              setDate(sel);
              setError("");
              setAdding(true);
            }}
          >
            <Icon name="plus" size={14} /> Add reminder
          </button>
        )}
      </div>

      <Modal open={adding} onClose={() => setAdding(false)} title="Add reminder">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await addWifiReminder(date, note);
              if (r.ok) {
                setAdding(false);
                setNote("");
                flash(r.message ?? "Added");
                router.refresh();
              } else setError(r.error);
            });
          }}
        >
          <div className="field">
            <label htmlFor="wfr_note">What</label>
            <input id="wfr_note" type="text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. Put up the new WiFi poster" autoFocus />
          </div>
          <div className="field">
            <label htmlFor="wfr_date">Date</label>
            <input id="wfr_date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          {error && <div className="form-err mb-12">{error}</div>}
          <div className="wf-modal-acts">
            <button type="button" className="btn btn-secondary" onClick={() => setAdding(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Saving…" : "Add reminder"}
            </button>
          </div>
        </form>
      </Modal>
      {flashEl}
    </div>
  );
}
