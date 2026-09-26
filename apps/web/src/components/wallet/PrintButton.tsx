"use client";

import { Icon } from "@/components/icons/Icon";

export function PrintButton({ label = "Print / Save as PDF" }: { label?: string }) {
  return (
    <button type="button" className="btn btn-gold btn-sm" onClick={() => window.print()}>
      <Icon name="download" size={13} /> {label}
    </button>
  );
}
