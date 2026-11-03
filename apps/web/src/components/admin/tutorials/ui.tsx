"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";
import type { TutorialCourse, TutorialLesson, TutorialPanel } from "@/lib/tutorials-shared";

// Small shared pieces of Admin → Tutorials: types, toast with Undo, confirm
// dialog, side drawer, switch and checkbox.

export type AdminLessonRow = TutorialLesson & { views: number; comp: number | null; up: number | null; dropAt: number | null; openNotes: number };
export type FeedbackRow = { id: string; lessonId: string; reasons: string[]; note: string | null; who: string; panel: TutorialPanel | null; when: string; fixed: boolean };
export type TutorialAnalytics = {
  period: number;
  learners: number;
  learnersDelta: number | null;
  views: number;
  viewsDelta: number | null;
  watchOpens: number;
  comp: number | null;
  up: number | null;
  days: number[];
  byPanel: Record<TutorialPanel, number>;
};
export type Pages = Record<TutorialPanel, { path: string; label: string }[]>;
export type Course = TutorialCourse;

/* ---------- toast ---------- */
type ToastFn = (msg: string, undo?: () => void | Promise<void>) => void;
const ToastCtx = createContext<ToastFn>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastHost({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ msg: string; undo?: () => void | Promise<void>; key: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback<ToastFn>((msg, undo) => {
    clearTimeout(timer.current);
    setT({ msg, undo, key: Date.now() });
    timer.current = setTimeout(() => setT(null), undo ? 6000 : 3200);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {t && (
        <div key={t.key} className="tu-toast" role="status">
          <Icon name="checkCircle" size={15} />
          <span>{t.msg}</span>
          {t.undo && (
            <button
              type="button"
              onClick={() => {
                void t.undo?.();
                setT(null);
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </ToastCtx.Provider>
  );
}

/* ---------- confirm ---------- */
type ConfirmOpts = { title: string; text: string; ok?: string; danger?: boolean };
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);

export function ConfirmHost({ children }: { children: ReactNode }) {
  const [c, setC] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const ask = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setC({ ...o, resolve })), []);
  const close = (v: boolean) => {
    c?.resolve(v);
    setC(null);
  };
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      {c && (
        <div className="tu-modal" onClick={(e) => e.target === e.currentTarget && close(false)}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="tu-confirm-t">
            <h3 id="tu-confirm-t">{c.title}</h3>
            <p>{c.text}</p>
            <div className="tu-modal-a">
              <button type="button" className="btn btn-secondary" onClick={() => close(false)}>
                Cancel
              </button>
              <button type="button" className={`btn ${c.danger ? "btn-danger" : "btn-gold"}`} onClick={() => close(true)} autoFocus>
                {c.ok ?? "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmCtx.Provider>
  );
}

/* ---------- drawer ---------- */
export function SideDrawer({ open, onClose, wide, title, eyebrow, badge, nav, children, foot }: { open: boolean; onClose: () => void; wide?: boolean; title: ReactNode; eyebrow?: string; badge?: ReactNode; nav?: ReactNode; children: ReactNode; foot?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector(".tu-modal, .tu-pv") && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="tu-scrim" onClick={onClose} />
      <aside className={`tu-drawer${wide ? " wide" : ""}`} role="dialog" aria-modal="true">
        <div className="tu-dr-h">
          {eyebrow && <span className="tu-eyebrow">{eyebrow}</span>}
          <b>{title}</b>
          {badge}
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>
        {nav}
        <div className="tu-dr-b">{children}</div>
        {foot && <div className="tu-dr-f">{foot}</div>}
      </aside>
    </>
  );
}

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" className={`tu-sw${on ? " on" : ""}`} onClick={() => onChange(!on)} aria-pressed={on} aria-label={label} disabled={disabled} />;
}
export function Check({ on, part }: { on: boolean; part?: boolean }) {
  return <span className={`tu-cb${on ? " on" : part ? " part" : ""}`}>{on && <Icon name="check" size={11} />}</span>;
}

/** Status pill for a lesson. */
export function StatusPill({ l, now }: { l: Pick<TutorialLesson, "status" | "publish_at">; now: number }) {
  if (l.status === "published") return <span className="tu-pill ok">Published</span>;
  if (l.status === "draft") return <span className="tu-pill draft">Draft</span>;
  const d = l.publish_at ? new Date(l.publish_at) : null;
  const live = d && d.getTime() <= now;
  return (
    <span className={`tu-pill ${live ? "ok" : "warn"}`}>
      <Icon name="clock" size={11} /> {live ? "Live" : d ? d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "Scheduled"}
    </span>
  );
}
