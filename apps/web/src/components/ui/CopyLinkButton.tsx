"use client";

import { useState } from "react";
import { Icon } from "@/components/icons/Icon";

/** Copies a link (or the current page's URL) to the clipboard. */
export function CopyLinkButton({ path, label = "Copy link", className = "btn btn-secondary btn-sm" }: { path?: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    const url = path ? new URL(path, window.location.origin).toString() : window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked — nothing else to do.
    }
  }
  return (
    <button type="button" className={className} onClick={copy}>
      <Icon name={copied ? "check" : "link"} size={13} /> {copied ? "Copied" : label}
    </button>
  );
}
