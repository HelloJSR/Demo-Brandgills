"use client";

import { useEffect, useId, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";

// Small shared pieces of the AI Content Studio pages: stat cards with a sparkline,
// a right-hand drawer and a toast with Undo. Styles: app/studio.css (st-*).

/** A tiny trend line under a stat. Flat when every value is the same. */
export function Spark({ values, color }: { values: number[]; color: string }) {
  const id = useId().replace(/[^a-z0-9]/gi, "");
  if (values.length < 2) return null;
  const w = 96;
  const h = 34;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 3 - ((v - min) / (max - min || 1)) * (h - 6)]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  return (
    <svg className="st-spark" viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <defs>
        <linearGradient id={`sg${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity=".28" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L ${w} ${h} L 0 ${h} Z`} fill={`url(#sg${id})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function StatCard({ label, icon, value, delta, down, spark, color, feature }: { label: string; icon: IconName; value: ReactNode; delta?: string; down?: boolean; spark?: number[]; color: string; feature?: boolean }) {
  return (
    <div className={`st-stat${feature ? " feature" : ""}`}>
      <div className="st-stat-lab">
        <span className="st-stat-ic">
          <Icon name={icon} size={14} />
        </span>
        {label}
      </div>
      <div className="st-stat-val">
        {value}
        {delta && <span className={`st-delta${down ? " down" : ""}`}>{delta}</span>}
      </div>
      {spark && <Spark values={spark} color={color} />}
    </div>
  );
}

/** Counts per week for the last `weeks` weeks (oldest first), for a sparkline. */
export function weekly(dates: Date[], weeks = 8, now = Date.now()): number[] {
  const out = new Array(weeks).fill(0) as number[];
  const week = 7 * 86_400_000;
  for (const d of dates) {
    const ago = Math.floor((now - d.getTime()) / week);
    if (ago >= 0 && ago < weeks) out[weeks - 1 - ago]++;
  }
  return out;
}

/** A panel that slides in from the right, for create / edit forms. Same contract as Modal. */
export function Drawer({ open, onClose, title, sub, children }: { open: boolean; onClose: () => void; title: string; sub?: string; children: ReactNode }) {
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="overlay drawer-overlay st-drawer-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer st-drawer" role="dialog" aria-modal="true" aria-labelledby={id}>
        <header className="st-drawer-h">
          <div>
            <h3 id={id}>{title}</h3>
            {sub && <p>{sub}</p>}
          </div>
          <button type="button" className="st-x" onClick={onClose} aria-label="Close">
            <Icon name="close" size={18} />
          </button>
        </header>
        <div className="st-drawer-b">{children}</div>
      </aside>
    </div>
  );
}

export interface ToastState {
  msg: string;
  undo?: () => void;
}

export function Toast({ toast, onDone }: { toast: ToastState | null; onDone: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(onDone, toast.undo ? 5000 : 2800);
    return () => clearTimeout(t);
  }, [toast, onDone]);
  if (!toast) return null;
  return (
    <div className="st-toast" role="status">
      <span className="st-toast-ok">
        <Icon name="check" size={14} />
      </span>
      {toast.msg}
      {toast.undo && (
        <button
          type="button"
          onClick={() => {
            toast.undo?.();
            onDone();
          }}
        >
          Undo
        </button>
      )}
    </div>
  );
}

/** The shell's "Create" buttons ask the open page to start a create flow. */
export const STUDIO_CREATE_EVENT = "studio:create";
export type StudioCreateKind = "campaign" | "email" | "message";

/** Calls `onValue` with a one-time ?key=<value> from the address on arrival, then removes it. */
export function useArrivalParam(key: string, onValue: (value: string) => void) {
  useEffect(() => {
    const url = new URL(window.location.href);
    const value = url.searchParams.get(key);
    if (!value) return;
    url.searchParams.delete(key);
    window.history.replaceState(window.history.state, "", url.toString());
    onValue(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per page, on arrival
  }, [key]);
}

/** Calls `onCreate` when the shell asks for `kind`, now or via ?create= on arrival. */
export function useStudioCreate(kind: StudioCreateKind | "ai" | "send-email", onCreate: () => void) {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("create") === kind) {
      url.searchParams.delete("create");
      window.history.replaceState(window.history.state, "", url.toString());
      onCreate();
    }
    const on = (e: Event) => (e as CustomEvent<string>).detail === kind && onCreate();
    window.addEventListener(STUDIO_CREATE_EVENT, on);
    return () => window.removeEventListener(STUDIO_CREATE_EVENT, on);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per page: the callback only opens a form.
  }, [kind]);
}
