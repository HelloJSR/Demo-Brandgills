"use client";

import { useState, useTransition } from "react";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { setSalesMemberActive } from "@/app/admin/sales/actions";

/** Active / inactive switch for a sales member (optimistic, reverts on error). */
export function SalesStatusToggle({ userId, active, name }: { userId: string; active: boolean; name: string }) {
  const [on, setOn] = useState(active);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [confirm, dialog] = useConfirm();

  const toggle = async () => {
    const next = !on;
    if (
      !next &&
      !(await confirm({
        title: `Deactivate ${name}?`,
        message: "They won't be able to sign in or earn team commission until you turn them back on.",
        confirmLabel: "Deactivate",
        tone: "danger",
      }))
    )
      return;
    setOn(next);
    setError(null);
    start(async () => {
      const res = await setSalesMemberActive(userId, next);
      if (res?.error) {
        setOn(!next);
        setError(res.error);
      }
    });
  };

  return (
    <span className="sm-toggle-wrap">
      <button type="button" role="switch" aria-checked={on} aria-label={on ? "Active — click to deactivate" : "Inactive — click to activate"} className={`sm-toggle${on ? " on" : ""}`} onClick={toggle} disabled={pending}>
        <span />
      </button>
      <span className={`sm-toggle-label${on ? " on" : ""}`}>{on ? "Active" : "Inactive"}</span>
      {error && <span className="sm-toggle-err">{error}</span>}
      {dialog}
    </span>
  );
}
