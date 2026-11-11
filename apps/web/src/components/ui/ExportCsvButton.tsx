"use client";

import { useState } from "react";
import { Icon } from "@/components/icons/Icon";

// The download buttons next to a table: CSV and PDF, both built in the browser
// from the rows the table shows. (The name stays so every existing page gets
// the PDF button without being touched.)

function toCsvValue(v: string | number): string {
  let t = String(v);
  // A leading = + - @ would be run as a formula by Excel; defuse it (plain numbers are left alone).
  if (/^[=+\-@\t\r]/.test(t) && typeof v !== "number") t = `'${t}`;
  return `"${t.replace(/"/g, '""')}"`;
}

function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const baseName = (filename: string) => filename.replace(/\.(csv|pdf)$/i, "");
const titleOf = (filename: string) =>
  baseName(filename)
    .replace(/[-_]+/g, " ")
    .replace(/\b\d{4}(?:\s\d{2}){0,2}\b/g, "")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());

export function ExportCsvButton({ filename, headers, rows, title }: { filename: string; headers: string[]; rows: (string | number)[][]; title?: string }) {
  const [busy, setBusy] = useState(false);

  function downloadCsv() {
    const lines = [headers, ...rows].map((r) => r.map(toCsvValue).join(","));
    save(new Blob([`﻿${lines.join("\r\n")}\r\n`], { type: "text/csv;charset=utf-8;" }), `${baseName(filename)}.csv`);
  }

  async function downloadPdf() {
    setBusy(true);
    try {
      // Loaded only when someone asks for a PDF, so the pages stay light.
      const [{ buildTablePdf }, { imageDataUrl }] = await Promise.all([import("@/lib/pdf-table"), import("@/lib/timezone")]);
      const logo = await imageDataUrl("/brand/logo-dark-text.png");
      const numeric = headers.map((_, c) => rows.length > 0 && rows.every((r) => typeof r[c] === "number" || r[c] === "" || /^[\d.,\-+%\s]+$/.test(String(r[c]))));
      const widths = headers.map((h, c) => Math.min(30, Math.max(6, h.length, ...rows.slice(0, 200).map((r) => String(r[c] ?? "").length))));
      const doc = buildTablePdf({
        title: title ?? (titleOf(filename) || "Report"),
        lines: [`${rows.length.toLocaleString("en-US")} row${rows.length === 1 ? "" : "s"}`],
        columns: headers.map((label, c) => ({ label, right: numeric[c], w: widths[c] })),
        rows: rows.map((r) => r.map((v) => String(v ?? ""))),
        logo,
      });
      save(doc.output("blob"), `${baseName(filename)}.pdf`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="export-btns" style={{ display: "inline-flex", gap: 6 }}>
      <button type="button" className="btn btn-secondary btn-sm" onClick={downloadCsv}>
        <Icon name="download" size={13} /> Export CSV
      </button>
      <button type="button" className="btn btn-secondary btn-sm" onClick={downloadPdf} disabled={busy}>
        <Icon name="download" size={13} /> {busy ? "Preparing…" : "Export PDF"}
      </button>
    </span>
  );
}
