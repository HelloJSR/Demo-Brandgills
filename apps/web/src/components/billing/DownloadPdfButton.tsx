"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";

/**
 * Saves the on-screen invoice / receipt as a real PDF file (no print dialog),
 * and can preview exactly what that file contains. The document is always
 * drawn on white A4 paper, so the file looks the same in light and dark mode
 * and on any screen size. `auto` starts the download as soon as the page opens
 * (the Download icon in the billing list).
 */

/** Snapshot of the document at its A4 layout. */
async function captureDocument(el: HTMLElement) {
  const { default: html2canvas } = await import("html2canvas-pro");
  // Wait for web fonts so the text isn't captured in a fallback face.
  await document.fonts?.ready;
  return html2canvas(el, {
    scale: 2,
    backgroundColor: "#ffffff",
    useCORS: true,
    logging: false,
    // Desktop layout even on a phone.
    windowWidth: 1280,
    onclone: (doc) => {
      // The clone's <link> stylesheets may not have loaded yet when the snapshot
      // is taken — that's what produced unstyled PDFs — so inline every rule.
      const css = Array.from(document.styleSheets)
        .map((sheet) => {
          try {
            return Array.from(sheet.cssRules)
              .map((r) => r.cssText)
              .join("\n");
          } catch {
            return ""; // cross-origin sheet
          }
        })
        .join("\n");
      const style = doc.createElement("style");
      style.textContent = css;
      doc.head.appendChild(style);
      doc.getElementById(el.id)?.classList.add("is-capture");
    },
  });
}

async function savePdf(el: HTMLElement, filename: string) {
  const canvas = await captureDocument(el);
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const imgH = (canvas.height * pageW) / canvas.width;
  // One A4 sheet (allowing a few mm of rounding): a single page at full width.
  if (imgH <= pageH + 3) {
    pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, pageW, Math.min(imgH, pageH), undefined, "FAST");
  } else {
    // Longer documents continue on the next page instead of shrinking.
    const pxPerPage = Math.floor((canvas.width * pageH) / pageW);
    for (let y = 0, page = 0; y < canvas.height; y += pxPerPage, page++) {
      const slice = document.createElement("canvas");
      slice.width = canvas.width;
      slice.height = Math.min(pxPerPage, canvas.height - y);
      slice.getContext("2d")?.drawImage(canvas, 0, y, canvas.width, slice.height, 0, 0, canvas.width, slice.height);
      if (page > 0) pdf.addPage();
      pdf.addImage(slice.toDataURL("image/png"), "PNG", 0, 0, pageW, (slice.height * pageW) / canvas.width, undefined, "FAST");
    }
  }
  pdf.save(`${filename}.pdf`);
}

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
      await savePdf(el, filename);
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

/** Shows the exact page image the PDF will contain. */
export function PreviewPdfButton({ targetId }: { targetId: string }) {
  const [busy, setBusy] = useState(false);
  const [image, setImage] = useState<string | null>(null);

  useEffect(() => {
    if (!image) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setImage(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [image]);

  async function preview() {
    const el = document.getElementById(targetId);
    if (!el) return;
    setBusy(true);
    try {
      setImage((await captureDocument(el)).toDataURL("image/png"));
    } catch {
      setImage(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => void preview()} disabled={busy}>
        <Icon name="eye" size={13} /> {busy ? "Rendering…" : "Preview PDF"}
      </button>
      {image && (
        <div className="bdx-preview no-print" role="dialog" aria-label="PDF preview" onClick={() => setImage(null)}>
          <div className="bdx-preview-box" onClick={(e) => e.stopPropagation()}>
            <div className="bdx-preview-head">
              <b>PDF preview — exactly what the downloaded file contains (A4)</b>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setImage(null)}>
                Close
              </button>
            </div>
            <div className="bdx-a4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt="PDF page preview" />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
