import { jsPDF } from "jspdf";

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
}

// jsPDF's built-in fonts only know Western characters; anything else is shown as "?".
const latin = (s: string) => s.replace(/[^\x20-\x7e\xa0-\xff]/g, "?");

export function buildTablePdf(opts: PdfTableOptions): jsPDF {
  const { title, lines = [], filters, columns, rows, note } = opts;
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
  const header = (first: boolean) => {
    doc.setFillColor(...ink);
    doc.rect(0, 0, W, first ? 64 : 34, "F");
    doc.setFillColor(...gold);
    doc.rect(0, first ? 64 : 34, W, 2, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(first ? 17 : 11);
    doc.text("BrandGills", M, first ? 30 : 22);
    doc.setTextColor(...gold);
    doc.text(" AI", M + doc.getTextWidth("BrandGills"), first ? 30 : 22);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(first ? 10 : 9);
    doc.setTextColor(210, 214, 220);
    if (first) doc.text("Report", M, 48);
    else doc.text(latin(title), M + 92, 22);
    doc.text(`Generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`, W - M, first ? 30 : 22, { align: "right" });
  };

  const footer = () => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...grey);
    doc.text("BrandGills · confidential: may contain personal data, handle with care", M, H - 18);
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
