"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { quickLeadStatus } from "@/lib/actions/sales-leads";

// My Leads → the Status column: change a lead's status right from the list.
// Clicks stay here so they don't open the row's details panel.
export function LeadQuickStatus({ id, status, options }: { id: string; status: string; options: { value: string; label: string; tone: string }[] }) {
  const router = useRouter();
  const [value, setValue] = useState(status);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const tone = options.find((o) => o.value === value)?.tone ?? "neutral";

  return (
    <span className="sl-quick" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <select
        className={`sl-quick-sel tone-${tone}`}
        value={value}
        disabled={pending}
        aria-label="Change status"
        onChange={(e) => {
          const next = e.target.value;
          const before = value;
          setValue(next);
          setError(null);
          start(async () => {
            const r = await quickLeadStatus(id, next);
            if (!r.ok) {
              setValue(before);
              setError(r.error);
              return;
            }
            setValue(r.status);
            router.refresh();
          });
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {pending && <small className="sl-sub">Saving…</small>}
      {error && <small className="sl-quick-err">{error}</small>}
    </span>
  );
}
