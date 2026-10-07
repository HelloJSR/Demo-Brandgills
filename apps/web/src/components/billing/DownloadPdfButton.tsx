"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";

/**
 * Saves the on-screen invoice / receipt as a real PDF file (no print dialog).
 * The document is always drawn on white paper, so the file looks the same in
 * light and dark mode. `auto` starts the download as soon as the page opens
 * (the Download icon in the billing list).
 */
export function DownloadPdfButton({ targetId, filename, auto = false, label = "Download PDF" }: { targetId: string; filename: string; auto?: boolean; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  async function download() {
    const el = document.getElementById(targetId);
    if (!el) return;
    setBusy(true);
    setError(null);
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
      // Wait for web fonts so the text isn't captured in a fallback face.
      await document.fonts?.ready;
      const canvas = await html2canvas(el, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false });
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = 8;
      let w = pageW - margin * 2;
      let h = (canvas.height * w) / canvas.width;
      // One page: shrink to fit if the document is taller than the sheet.
      if (h > pageH - margin * 2) {
        h = pageH - margin * 2;
        w = (canvas.width * h) / canvas.height;
      }
      pdf.addImage(canvas.toDataURL("image/png"), "PNG", (pageW - w) / 2, margin, w, h, undefined, "FAST");
      pdf.save(`${filename}.pdf`);
    } catch {
      setError("Couldn't create the PDF. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!auto || started.current) return;
    started.current = true;
    const t = setTimeout(() => void download(), 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);

  return (
    <span className="bd-dl">
      <button type="button" className="btn btn-gold btn-sm" onClick={() => void download()} disabled={busy}>
        <Icon name="download" size={13} /> {busy ? "Preparing PDF…" : label}
      </button>
      {error && <small className="bd-dl-err">{error}</small>}
    </span>
  );
}
