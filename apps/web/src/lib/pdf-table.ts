import { jsPDF } from "jspdf";
import { COMPANY_NAME, SITE_NAME, fmtStamp } from "@/lib/timezone";

// One printable table report, used by every PDF download in the app: the
// "PDF" buttons next to the CSV buttons (built in the browser) and the Data
// Export screen (built on the server). Landscape A4, BrandGills header,
// repeated column headings, page numbers.

export interface PdfColumn {
  label: string;
  /** Numbers and amounts line up on the right. */
  right?: boolean;
  /** Relative width. */
  w?: number;
}

export interface PdfTableOptions {
  title: string;
  /** Lines under the title (counts, who exported it). */
  lines?: string[];
  /** The filters in plain words; shown under the title. */
  filters?: string[];
  columns: PdfColumn[];
  /** Cells as the text to print. */
  rows: string[][];
  /** Extra note under the table, e.g. when the PDF holds only part of the list. */
  note?: string;
  /** The BrandGills logo as a data URL (black text, for the white header). */
  logo?: string | null;
  /** Registered company name; Admin → Settings → Billing where the caller has it. */
  company?: string;
  /** Time zone for the "Generated" time; the device's own when left out. */
  timeZone?: string;
}

// jsPDF's built-in fonts only know Western characters; anything else is shown as "?".
const latin = (s: string) => s.replace(/[^\x20-\x7e\xa0-\xff]/g, "?");

export function buildTablePdf(opts: PdfTableOptions): jsPDF {
  const { title, lines = [], filters, columns, rows, note, logo, company = COMPANY_NAME, timeZone } = opts;
  const stamp = fmtStamp(new Date(), timeZone);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 36;
  const gold: [number, number, number] = [217, 168, 86];
  const ink: [number, number, number] = [22, 24, 29];
  const grey: [number, number, number] = [110, 114, 122];

  const weights = columns.map((c) => c.w ?? 1);
  const sum = weights.reduce((s, w) => s + w, 0);
  const widths = weights.map((w) => ((W - 2 * M) * w) / sum);
  const rowH = 20;
  const pad = 5;

  const fit = (text: string, width: number): string => {
    const t = latin(text);
    if (doc.getTextWidth(t) <= width - 2 * pad) return t;
    let out = t;
    while (out.length > 1 && doc.getTextWidth(`${out}...`) > width - 2 * pad) out = out.slice(0, -1);
    return `${out.trimEnd()}...`;
  };

  let page = 1;
  // White header: logo and registered name on the left, when and where it came from on the right.
  const header = (first: boolean) => {
    const band = first ? 64 : 34;
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, W, band, "F");
    doc.setFillColor(...gold);
    doc.rect(0, band, W, 2, "F");
    const logoH = first ? 22 : 13;
    let afterLogo = M;
    try {
      if (logo) {
        doc.addImage(logo, "PNG", M, first ? 14 : 10, logoH * (1200 / 179), logoH, "bg-logo", "FAST");
        afterLogo = M + logoH * (1200 / 179) + 12;
      }
    } catch {
      afterLogo = M;
    }
    if (afterLogo === M) {
      doc.setTextColor(...ink);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(first ? 17 : 11);
      doc.text("BrandGills", M, first ? 30 : 22);
      doc.setTextColor(...gold);
      doc.text(" AI", M + doc.getTextWidth("BrandGills"), first ? 30 : 22);
      afterLogo = M + 100;
    }
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grey);
    if (first) {
      doc.setFontSize(9);
      doc.text(latin(company), M, 52);
      doc.text(`Generated ${latin(stamp)}`, W - M, 30, { align: "right" });
      doc.text(SITE_NAME, W - M, 44, { align: "right" });
    } else {
      doc.setFontSize(9);
      doc.text(latin(title), afterLogo, 22);
      doc.text(`Generated ${latin(stamp)}`, W - M, 22, { align: "right" });
    }
  };

  const footer = () => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...grey);
    doc.text(latin(`${SITE_NAME}  ·  ${company}  ·  Confidential: may contain personal data, handle with care`), M, H - 18);
    doc.text(`Page ${page}`, W - M, H - 18, { align: "right" });
  };

  const tableHead = (y: number) => {
    doc.setFillColor(243, 240, 232);
    doc.rect(M, y, W - 2 * M, rowH, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...ink);
    let x = M;
    columns.forEach((c, i) => {
      doc.text(fit(c.label, widths[i]), c.right ? x + widths[i] - pad : x + pad, y + 13, { align: c.right ? "right" : "left" });
      x += widths[i];
    });
    return y + rowH;
  };

  header(true);
  let y = 84;
  doc.setTextColor(...ink);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(latin(title), M, y);
  y += 16;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...grey);
  for (const l of lines) {
    doc.text(latin(l), M, y);
    y += 12;
  }
  if (filters) {
    const filterText = filters.length ? `Filters: ${filters.join("  ·  ")}` : "Filters: none (all records)";
    for (const line of doc.splitTextToSize(latin(filterText), W - 2 * M) as string[]) {
      doc.text(line, M, y);
      y += 11;
    }
  }
  y += 8;

  y = tableHead(y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  rows.forEach((r, n) => {
    if (y + rowH > H - 36) {
      footer();
      doc.addPage();
      page += 1;
      header(false);
      y = tableHead(44);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
    }
    if (n % 2 === 1) {
      doc.setFillColor(250, 249, 246);
      doc.rect(M, y, W - 2 * M, rowH, "F");
    }
    doc.setTextColor(...ink);
    let x = M;
    columns.forEach((c, i) => {
      doc.text(fit(r[i] ?? "", widths[i]), c.right ? x + widths[i] - pad : x + pad, y + 13, { align: c.right ? "right" : "left" });
      x += widths[i];
    });
    doc.setDrawColor(235, 233, 226);
    doc.line(M, y + rowH, W - M, y + rowH);
    y += rowH;
  });

  doc.setFontSize(9);
  doc.setTextColor(...grey);
  if (!rows.length) doc.text("No records.", M + pad, y + 16);
  else if (note) doc.text(latin(note), M, y + 18);
  footer();
  return doc;
}
