import "server-only";
import { buildTablePdf } from "@/lib/pdf-table";
import { PDF_LOGO_PNG_BASE64 } from "@/lib/email-logo";
import { formatCell, type Cell, type ExportColumn, type Row } from "@/lib/admin/exports/meta";

// The two download formats of Admin → Data Export. CSV opens in Excel / Google
// Sheets; PDF is a printable report with the filters written at the top.

/** A cell as plain CSV text. Dates are ISO, money has two decimals, and a leading = + - @ is defused so Excel never runs it as a formula. */
function csvCell(v: Cell, kind: ExportColumn["kind"]): string {
  let t = "";
  if (v === null || v === undefined) t = "";
  else if (kind === "money") t = Number(v).toFixed(2);
  else if (kind === "datetime") t = String(v).replace("T", " ").slice(0, 16);
  else t = String(v);
  if (/^[=+\-@\t\r]/.test(t) && kind !== "money" && kind !== "number") t = `'${t}`;
  return `"${t.replace(/"/g, '""')}"`;
}

export function buildCsv(columns: ExportColumn[], rows: Row[]): string {
  const lines = [columns.map((c) => `"${c.label.replace(/"/g, '""')}"`).join(","), ...rows.map((r) => columns.map((c) => csvCell(r[c.key] ?? null, c.kind)).join(","))];
  // The BOM makes Excel read the file as UTF-8 (names in any language).
  return `﻿${lines.join("\r\n")}\r\n`;
}

export const PDF_MAX_ROWS = 1500;

export function buildPdf(opts: { title: string; filters: string[]; columns: ExportColumn[]; rows: Row[]; total: number; capped: boolean; generatedBy: string; company?: string; timeZone?: string }): Buffer {
  const { title, filters, columns, rows, total, capped, generatedBy, company, timeZone } = opts;
  const shown = rows.slice(0, PDF_MAX_ROWS);
  const doc = buildTablePdf({
    title,
    logo: `data:image/png;base64,${PDF_LOGO_PNG_BASE64}`,
    company,
    timeZone,
    lines: [`${total.toLocaleString("en-US")} record${total === 1 ? "" : "s"}${capped ? " (the first 20,000 matching the filters)" : ""} · exported by ${generatedBy}`],
    filters,
    columns: columns.map((c) => ({ label: c.label, right: c.kind === "money" || c.kind === "number", w: c.w })),
    rows: shown.map((r) => columns.map((c) => formatCell(r[c.key] ?? null, c.kind))),
    note: rows.length > shown.length ? `Showing the first ${shown.length.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} records. Download the CSV for the full list.` : undefined,
  });
  return Buffer.from(doc.output("arraybuffer"));
}
