import "server-only";
import { jsPDF } from "jspdf";
import { currencyForCountry, inrToLocal } from "@/lib/currency";
import { taxSplit } from "@/lib/admin/invoices";
import { formatIbanGroups } from "@/lib/bank-account";
import { PDF_LOGO_PNG_BASE64 } from "@/lib/email-logo";

// The invoice (or, for a wallet top-up, the receipt) attached to the payment
// e-mail. Same numbers and tax split as the document in Billing on the site.
// A4 portrait, BrandGills logo, seller and buyer blocks, one line item, the
// tax split, how it was paid, and BrandGills' bank details.

export interface InvoicePdfInput {
  kind: "invoice" | "receipt";
  number: string;
  date: string;
  seller: { company: string; address?: string; taxId?: string; supportEmail: string; bank?: { holder: string; iban: string; bic: string; bank: string } };
  /** `country` is the ISO code (sets the currency and VAT / GST); `countryLabel` is what is printed. */
  buyer: { name: string; username?: string | null; email?: string | null; country: string | null; countryLabel?: string | null };
  item: string;
  detail?: string;
  /** Tax-inclusive amount, INR (what the site records). */
  amountInr: number;
  /** The tax % actually charged (0 = none). */
  taxPct: number;
  paymentRef: string;
  /** Admin → Invoice Settings for this buyer (title, logo, tax wording, footer, extra fields). */
  format?: { title: string; showLogo: boolean; taxName: string; statusLine: string; footer: string; extras: { label: string; value: string; place: "company" | "details" | "bottom" }[] };
  /** Memberships: plan price and what came off it, INR. */
  breakdown?: { priceInr: number; discounts: { label: string; amountInr: number }[] };
}

// jsPDF's built-in fonts only know Western characters.
const latin = (s: string) => s.replace(/[^\x20-\x7e\xa0-\xff]/g, "");

export function buildInvoicePdf(i: InvoicePdfInput): Buffer {
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const W = doc.internal.pageSize.getWidth();
  const M = 48;
  const ink: [number, number, number] = [20, 20, 20];
  const grey: [number, number, number] = [112, 107, 99];
  const gold: [number, number, number] = [201, 162, 75];
  const line: [number, number, number] = [228, 223, 213];

  const cur = currencyForCountry(i.buyer.country);
  const money = (inr: number) => `${cur.code} ${inrToLocal(inr, i.buyer.country).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const isInvoice = i.kind === "invoice";
  const fmt = i.format ?? { title: "Invoice", showLogo: true, taxName: i.buyer.country === "IN" ? "GST" : "VAT", statusLine: "", footer: "", extras: [] };
  const taxName = fmt.taxName;
  const withTax = isInvoice && i.taxPct > 0;
  const { net, tax } = taxSplit(i.amountInr, withTax ? i.taxPct : 0);
  const extra = (place: "company" | "details" | "bottom") => fmt.extras.filter((x) => x.place === place).map((x) => (x.label ? `${x.label}: ${x.value}` : x.value));
  const date = new Date(i.date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  // Gold rule + logo + document title
  doc.setFillColor(...gold);
  doc.rect(0, 0, W, 6, "F");
  if (fmt.showLogo) doc.addImage(`data:image/png;base64,${PDF_LOGO_PNG_BASE64}`, "PNG", M, 40, 188, 28, "logo", "FAST");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.setTextColor(...ink);
  doc.text(isInvoice ? latin(fmt.title).toUpperCase() : "PAYMENT RECEIPT", W - M, 58, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...grey);
  doc.text(`${isInvoice ? "Invoice" : "Receipt"} no. ${latin(i.number)}`, W - M, 76, { align: "right" });
  doc.text(`Date ${date}`, W - M, 90, { align: "right" });
  extra("details").forEach((l, n) => doc.text(latin(l), W - M, 104 + n * 13, { align: "right" }));

  // Seller / buyer
  let y = 128;
  const block = (x: number, title: string, lines: string[]) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...gold);
    doc.text(title, x, y);
    doc.setFontSize(10.5);
    doc.setTextColor(...ink);
    let yy = y + 16;
    lines.filter(Boolean).forEach((l, n) => {
      doc.setFont("helvetica", n === 0 ? "bold" : "normal");
      if (n > 0) doc.setTextColor(...grey);
      for (const part of doc.splitTextToSize(latin(l), 220) as string[]) {
        doc.text(part, x, yy);
        yy += 14;
      }
    });
    return yy;
  };
  const sellerEnd = block(M, "FROM", [i.seller.company, ...(i.seller.address ?? "").split("\n"), i.seller.taxId ? `${taxName} no. ${i.seller.taxId}` : "", i.seller.supportEmail, ...extra("company")]);
  const buyerEnd = block(W / 2 + 10, "BILLED TO", [i.buyer.name, i.buyer.username ? `@${i.buyer.username.replace(/^@/, "")}` : "", i.buyer.email ?? "", i.buyer.countryLabel ?? i.buyer.country ?? ""]);
  y = Math.max(sellerEnd, buyerEnd) + 18;

  // Line item table
  doc.setFillColor(247, 244, 238);
  doc.rect(M, y, W - 2 * M, 26, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...grey);
  doc.text("DESCRIPTION", M + 12, y + 17);
  doc.text("AMOUNT", W - M - 12, y + 17, { align: "right" });
  y += 26;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(...ink);
  doc.text(latin(i.item), M + 12, y + 22);
  doc.text(money(isInvoice ? (i.breakdown ? i.breakdown.priceInr : withTax ? net : i.amountInr) : i.amountInr), W - M - 12, y + 22, { align: "right" });
  if (i.detail) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(...grey);
    doc.text(latin(i.detail), M + 12, y + 37);
  }
  y += i.detail ? 50 : 38;
  doc.setDrawColor(...line);
  doc.line(M, y, W - M, y);

  // Totals
  y += 22;
  const row = (label: string, value: string, strong = false) => {
    doc.setFont("helvetica", strong ? "bold" : "normal");
    doc.setFontSize(strong ? 12 : 10.5);
    doc.setTextColor(...(strong ? ink : grey));
    doc.text(label, W - M - 180, y);
    doc.setTextColor(...ink);
    doc.text(value, W - M - 12, y, { align: "right" });
    y += strong ? 22 : 18;
  };
  if (isInvoice && i.breakdown) {
    row("Plan price", money(i.breakdown.priceInr));
    for (const d of i.breakdown.discounts) row(latin(d.label).slice(0, 34), `- ${money(d.amountInr)}`);
  }
  if (withTax) {
    row(`Subtotal (excl. ${latin(taxName)})`, money(net));
    row(`${latin(taxName)} (${i.taxPct}%)`, money(tax));
  }
  doc.setDrawColor(...line);
  doc.line(W - M - 190, y - 8, W - M, y - 8);
  y += 6;
  row(isInvoice ? "Total paid" : "Amount received", money(i.amountInr), true);

  // Payment
  y += 18;
  doc.setFillColor(...gold);
  doc.rect(M, y, 3, 46, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...ink);
  doc.text("PAID IN FULL", M + 14, y + 14);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(...grey);
  doc.text(`Card payment via Stripe on ${date}`, M + 14, y + 29);
  doc.text(`Payment reference: ${latin(i.paymentRef)}`, M + 14, y + 42);
  y += 70;
  if (withTax) {
    doc.setFontSize(9);
    doc.text(`Prices include ${latin(taxName)}.`, M, y);
    y += 22;
  } else if (isInvoice && fmt.statusLine) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(...ink);
    doc.text(latin(fmt.statusLine), M, y);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grey);
    y += 22;
  }
  const bottom = isInvoice ? extra("bottom") : [];
  if (bottom.length) {
    doc.setFontSize(9.5);
    bottom.forEach((l, n) => doc.text(latin(l), M, y + n * 13));
    y += bottom.length * 13 + 12;
  }

  // Bank details
  if (i.seller.bank?.iban) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...gold);
    doc.text("BANK DETAILS", M, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(...grey);
    const b = i.seller.bank;
    [`${b.holder}`, `IBAN ${formatIbanGroups(b.iban)}   BIC ${b.bic}`, b.bank].filter(Boolean).forEach((l, n) => doc.text(latin(l), M, y + 15 + n * 13));
  }

  // Footer
  const H = doc.internal.pageSize.getHeight();
  doc.setDrawColor(...line);
  doc.line(M, H - 64, W - M, H - 64);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...grey);
  doc.text(`This ${isInvoice ? "invoice" : "receipt"} was issued electronically by ${latin(i.seller.company)} and is valid without a signature.`, M, H - 46);
  doc.text(isInvoice && fmt.footer ? latin(fmt.footer) : `Questions about this ${isInvoice ? "invoice" : "payment"}? Write to ${i.seller.supportEmail}`, M, H - 32);
  doc.text(`brandgills.ai  ·  ${latin(i.seller.company)}`, W - M, H - 32, { align: "right" });

  return Buffer.from(doc.output("arraybuffer"));
}
