"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { MediaKitPdfPreview, type MediaKitPdfData } from "./MediaKitPdfPreview";

/**
 * The media kit's actions as a ⋮ menu on the profile banner: copy the public
 * link (the signed-out /kit/<slug> page — not this private page) and export
 * the PDF. `sharePath` is null when the kit can't be shared (no usable
 * username, or the profile is private).
 */
export function MediaKitActions({ pdfData, sharePath }: { pdfData: MediaKitPdfData; sharePath: string | null }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function copyLink() {
    if (!sharePath) return;
    try {
      await navigator.clipboard.writeText(new URL(sharePath, window.location.origin).toString());
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
        setOpen(false);
      }, 1200);
    } catch {
      // Clipboard blocked — nothing else to do.
    }
  }

  return (
    <div className="mk-menu" ref={ref}>
      <button type="button" className="mk-menu-btn" aria-label="Media kit options" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="moreHoriz" size={18} />
      </button>
      {open && (
        <div className="mk-menu-list" role="menu">
          <button type="button" role="menuitem" onClick={copyLink} disabled={!sharePath} title={sharePath ? undefined : "Set a username and make your profile public first"}>
            <Icon name={copied ? "check" : "link"} size={14} />
            <span>
              <b>{copied ? "Link copied" : "Copy share link"}</b>
              <small>{sharePath ? "Public page — no login needed" : "Needs a username & public profile"}</small>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setPreviewOpen(true);
            }}
          >
            <Icon name="download" size={14} />
            <span>
              <b>Export PDF</b>
              <small>Download a printable media kit</small>
            </span>
          </button>
        </div>
      )}
      {previewOpen && <MediaKitPdfPreview data={pdfData} onClose={() => setPreviewOpen(false)} />}
    </div>
  );
}
