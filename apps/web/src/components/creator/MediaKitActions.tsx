"use client";

import { Icon } from "@/components/icons/Icon";

export function MediaKitActions() {
  return (
    <>
      <button
        className="btn btn-secondary"
        type="button"
        onClick={() => {
          navigator.clipboard.writeText(window.location.href);
        }}
      >
        <Icon name="link" size={15} /> Copy Share Link
      </button>
      <button className="btn btn-gold" type="button" onClick={() => window.print()}>
        <Icon name="download" size={15} /> Export PDF
      </button>
    </>
  );
}
