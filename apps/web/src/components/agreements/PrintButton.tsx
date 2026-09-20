"use client";

import { useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icons/Icon";
import type { jsPDF } from "jspdf";

/** Renders the agreement document (the same styled contract card the user
 *  reviews on screen) into a real multi-page PDF, then shows it in an
 *  inline preview before the file actually saves — so a bad export can be
 *  closed instead of landing in Downloads. Captures the live DOM 1:1 with
 *  html2canvas (jsPDF's own `.html()` re-lays the content out in a
 *  detached iframe, which broke the grid width here), then slices that
 *  single tall image across A4 pages — each break is walked to the
 *  nearest blank band of rows (never a single row, which can just be a
 *  rounded corner's antialiased edge), and a break that would land inside
 *  a signer card is pushed to that card's top instead, so the whole card
 *  (and its signature image) moves to the next page together rather than
 *  splitting. (A zoomed-down "shrink to fit one fewer page" pass was
 *  tried here and pulled — it broke word spacing in the captured text —
 *  so a small overflow just gets its own, possibly sparse, extra page.)
 *  Always captured in the light theme regardless of the viewer's current
 *  theme, since a dark background with light text isn't a usable printed
 *  contract. Every page gets a faint (8% opacity) diagonal "BrandGills"
 *  watermark, low enough to read as a background mark rather than
 *  competing with the text it crosses, standard print margins instead of
 *  content running edge to edge, and a footer rule with a page number. */
export function PrintButton({ docRef, filename }: { docRef: RefObject<HTMLDivElement | null>; filename: string }) {
  const [preparing, setPreparing] = useState(false);
  const [preview, setPreview] = useState<{ url: string; pdf: jsPDF } | null>(null);

  async function handlePrepare() {
    const node = docRef.current;
    if (!node) return;
    setPreparing(true);
    const root = document.documentElement;
    const prevTheme = root.getAttribute("data-theme");
    root.setAttribute("data-theme", "light");
    try {
      // Let the light-theme CSS variables actually repaint before capture.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const [{ default: html2canvas }, { jsPDF: JsPDF, GState }] = await Promise.all([import("html2canvas"), import("jspdf")]);

      const pdf = new JsPDF({ unit: "pt", format: "a4" });
      const pageWidthPt = pdf.internal.pageSize.getWidth();
      const pageHeightPt = pdf.internal.pageSize.getHeight();
      // Standard print margins — the previous version ran content edge to
      // edge with no page number, which read as a raw export rather than
      // a document. Bottom margin is taller to leave room for the footer.
      const MARGIN_X = 32;
      const MARGIN_TOP = 28;
      const MARGIN_BOTTOM = 42;
      const contentWidthPt = pageWidthPt - MARGIN_X * 2;
      const contentHeightPt = pageHeightPt - MARGIN_TOP - MARGIN_BOTTOM;

      const canvas = await html2canvas(node, {
        scale: 2,
        useCORS: true,
        backgroundColor: "#ffffff",
        // Strip the live sign/accept/reject controls out of the cloned
        // DOM before it's rasterized — a downloaded contract shows the
        // terms and any signatures already captured, never in-progress
        // form UI.
        onclone: (clonedDoc) => {
          clonedDoc.querySelectorAll(".agr-sign-form, .agr-decision-actions, .agr-reject-box, .agr-signer-edit-btn").forEach((el) => el.remove());
        },
      });

      const pxPerPt = canvas.width / contentWidthPt;
      const pageHeightPx = Math.floor(contentHeightPt * pxPerPt);

      // The whole "Electronic Signatures" section (heading + both cards)
      // must never be sliced apart — not just each card individually, but
      // the heading can't be orphaned from the cards below it either.
      // Measured on the live DOM (not the html2canvas clone) and
      // converted into canvas-pixel ranges a page break isn't allowed to
      // land inside. #signatures is listed first so it wins ties over the
      // narrower .agr-signer ranges nested inside it.
      const nodeRect = node.getBoundingClientRect();
      const canvasScale = canvas.width / node.offsetWidth;
      const protectedRanges = Array.from(node.querySelectorAll("#signatures, .agr-signer")).map((el) => {
        const r = el.getBoundingClientRect();
        return { top: (r.top - nodeRect.top) * canvasScale, bottom: (r.bottom - nodeRect.top) * canvasScale };
      });

      const ctx = canvas.getContext("2d")!;
      function isRowBlank(y: number): boolean {
        const row = ctx.getImageData(0, y, canvas.width, 1).data;
        for (let i = 0; i < row.length; i += 4) {
          if (row[i] < 250 || row[i + 1] < 250 || row[i + 2] < 250) return false;
        }
        return true;
      }
      // A single blank row can be the anti-aliased edge of a rounded
      // corner or border — one pixel above a card, not real whitespace
      // between elements. Require a solid BAND of blank rows before
      // trusting it's a genuine gap, then cut through its middle so both
      // pages keep a clean margin instead of an orphaned sliver of the
      // next card's top edge.
      const BLANK_BAND = 6;
      function isBandBlank(yStart: number): boolean {
        if (yStart < 0 || yStart + BLANK_BAND > canvas.height) return false;
        for (let k = 0; k < BLANK_BAND; k++) {
          if (!isRowBlank(yStart + k)) return false;
        }
        return true;
      }
      // Walk back from the ideal break point to the nearest blank band
      // (searching most of a page's height, so it can always clear a
      // signer card); if nothing blank turns up above, walk forward
      // instead — a slightly short page beats cutting through content.
      function findCutRow(idealY: number): number {
        // If the ideal break falls inside a protected card, the real
        // target is that card's top edge — the whole card moves to the
        // next page instead of being split (which also stops its
        // signature image from getting orphaned onto a near-blank page
        // by itself, since the card + its image move together).
        const hit = protectedRanges.find((r) => idealY > r.top && idealY < r.bottom);
        const target = hit ? hit.top : idealY;

        const mid = Math.floor(BLANK_BAND / 2);
        const backLimit = Math.max(1, target - Math.floor(pageHeightPx * 0.9));
        for (let y = target; y > backLimit; y--) {
          if (isBandBlank(y)) return y + mid;
        }
        const forwardLimit = Math.min(canvas.height - BLANK_BAND, target + Math.floor(pageHeightPx * 0.4));
        for (let y = target; y < forwardLimit; y++) {
          if (isBandBlank(y)) return y + mid;
        }
        return target;
      }

      let sourceY = 0;
      let firstPage = true;
      while (sourceY < canvas.height) {
        const idealEnd = Math.min(sourceY + pageHeightPx, canvas.height);
        const sliceEnd = idealEnd >= canvas.height ? canvas.height : findCutRow(idealEnd);
        const sliceHeight = Math.max(1, sliceEnd - sourceY);

        const sliceCanvas = document.createElement("canvas");
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = sliceHeight;
        const sliceCtx = sliceCanvas.getContext("2d")!;
        sliceCtx.fillStyle = "#ffffff";
        sliceCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        sliceCtx.drawImage(canvas, 0, sourceY, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);

        if (!firstPage) pdf.addPage();
        // JPEG, not PNG — this is a page of mostly text on solid white, so
        // lossless PNG just bloats the file (a 2-page agreement was coming
        // out at 14MB+); high-quality JPEG looks identical here at a
        // fraction of the size.
        pdf.addImage(sliceCanvas.toDataURL("image/jpeg", 0.92), "JPEG", MARGIN_X, MARGIN_TOP, contentWidthPt, sliceHeight / pxPerPt);
        firstPage = false;
        sourceY = sliceEnd;
      }

      const pageCount = pdf.getNumberOfPages();
      for (let i = 1; i <= pageCount; i++) {
        pdf.setPage(i);
        // Real alpha transparency (not just a pale color) — at full
        // opacity the watermark's letterforms visually collided with the
        // body text wherever they crossed; at ~8% opacity it reads as a
        // faint background mark instead of competing with the content.
        pdf.saveGraphicsState();
        pdf.setGState(new GState({ opacity: 0.08 }));
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(64);
        pdf.setTextColor(120, 95, 30);
        pdf.text("BrandGills", pageWidthPt / 2, pageHeightPt / 2, { angle: 35, align: "center", baseline: "middle" });
        pdf.restoreGraphicsState();

        // A standard document footer — a thin rule plus a page number —
        // instead of content ending flush against the raw page edge.
        pdf.setDrawColor(210, 205, 190);
        pdf.setLineWidth(0.5);
        pdf.line(MARGIN_X, pageHeightPt - MARGIN_BOTTOM + 14, pageWidthPt - MARGIN_X, pageHeightPt - MARGIN_BOTTOM + 14);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(8);
        pdf.setTextColor(140, 140, 140);
        pdf.text("BrandGills · Content Collaboration Agreement", MARGIN_X, pageHeightPt - MARGIN_BOTTOM + 26);
        pdf.text(`Page ${i} of ${pageCount}`, pageWidthPt - MARGIN_X, pageHeightPt - MARGIN_BOTTOM + 26, { align: "right" });
      }

      const url = pdf.output("bloburl") as unknown as string;
      setPreview({ url, pdf });
    } finally {
      if (prevTheme) root.setAttribute("data-theme", prevTheme);
      else root.removeAttribute("data-theme");
      setPreparing(false);
    }
  }

  function closePreview() {
    if (preview) URL.revokeObjectURL(preview.url);
    setPreview(null);
  }

  function confirmDownload() {
    preview?.pdf.save(filename);
    closePreview();
  }

  return (
    <>
      <button type="button" className="btn btn-secondary" onClick={handlePrepare} disabled={preparing}>
        <Icon name="download" size={15} /> {preparing ? "Preparing…" : "Download PDF"}
      </button>

      {preview &&
        createPortal(
          <div className="pdfkit-overlay" onClick={closePreview}>
            <div className="pdfkit-shell" onClick={(e) => e.stopPropagation()}>
              <div className="pdfkit-toolbar">
                <div className="pdfkit-toolbar-title">
                  <Icon name="agreement" size={16} /> <span>Agreement PDF Preview</span>
                </div>
                <div className="pdfkit-toolbar-actions">
                  <button className="btn btn-gold btn-sm" type="button" onClick={confirmDownload}>
                    <Icon name="download" size={14} /> Download
                  </button>
                  <button className="icon-btn" type="button" title="Close" onClick={closePreview}>
                    <Icon name="close" size={15} />
                  </button>
                </div>
              </div>
              <div className="pdfkit-scroll">
                <iframe src={preview.url} title="Agreement PDF preview" className="pdfkit-pdf-frame" />
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
