"use client";

import { Icon } from "@/components/icons/Icon";

export function PrintButton() {
  return (
    <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
      <Icon name="download" size={15} /> Download PDF
    </button>
  );
}
