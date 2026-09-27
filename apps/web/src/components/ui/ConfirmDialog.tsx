"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "@/components/icons/Icon";

export interface ConfirmOptions {
  title?: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" = red confirm button (deactivate, reject, delete…). */
  tone?: "default" | "danger";
  icon?: IconName;
}

/**
 * In-app replacement for window.confirm(): `const [confirm, dialog] = useConfirm();`
 * then `if (await confirm({ message })) …` and render `{dialog}` once.
 */
export function useConfirm(): [(opts: ConfirmOptions) => Promise<boolean>, ReactNode] {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const confirm = useCallback((o: ConfirmOptions) => {
    setOpts(o);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const close = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOpts(null);
  }, []);

  const dialog = opts ? <ConfirmDialog {...opts} onClose={close} /> : null;
  return [confirm, dialog];
}

function ConfirmDialog({ title, message, confirmLabel = "Confirm", cancelLabel = "Cancel", tone = "default", icon, onClose }: ConfirmOptions & { onClose: (ok: boolean) => void }) {
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="cfm-overlay" onClick={(e) => e.target === e.currentTarget && onClose(false)}>
      <div className={`cfm-box ${tone}`} role="alertdialog" aria-modal="true" aria-labelledby="cfm-title">
        <span className="cfm-icon">
          <Icon name={icon ?? (tone === "danger" ? "warning" : "info")} size={20} />
        </span>
        <h3 id="cfm-title">{title ?? (tone === "danger" ? "Are you sure?" : "Please confirm")}</h3>
        <div className="cfm-msg">{message}</div>
        <div className="cfm-actions">
          <button type="button" className="btn btn-secondary" onClick={() => onClose(false)}>
            {cancelLabel}
          </button>
          <button type="button" ref={confirmRef} className={`btn ${tone === "danger" ? "btn-danger cfm-danger" : "btn-gold"}`} onClick={() => onClose(true)}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
