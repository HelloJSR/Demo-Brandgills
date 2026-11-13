import { DEFAULT_INVOICE_FORMAT, type InvoiceExtraField, type InvoiceExtraPlace, type InvoiceFormat, type PlatformSettings } from "@brandgills/shared";

// The invoice layout for one buyer: the admin's default (Admin → Finance →
// Invoices → Invoice Settings), then that country's own changes. Empty company,
// address and tax no. fall back to Admin → Settings → Billing. Used by the
// invoice in Billing, the PDF attached to the payment e-mail, the e-mail itself
// and the admin invoice pages, so they always agree.

export const COMPANY_FALLBACK = "BrandGills Ventures F.Z.E.";
/** The website shown under the company on invoices and receipts. */
export const INVOICE_WEBSITE = "brandgills.ai";
const PLACES: InvoiceExtraPlace[] = ["company", "details", "bottom"];

export interface ResolvedInvoiceFormat extends InvoiceFormat {
  /** The tax % actually applied (0 when tax is off). */
  effectiveTaxPct: number;
}

/** Cleans one stored format (settings are plain JSON). */
export function cleanInvoiceFormat(raw: Partial<InvoiceFormat> | null | undefined): Partial<InvoiceFormat> {
  if (!raw || typeof raw !== "object") return {};
  const out: Partial<InvoiceFormat> = {};
  const str = (v: unknown, max: number) => String(v ?? "").slice(0, max);
  if ("title" in raw) out.title = str(raw.title, 60).trim() || DEFAULT_INVOICE_FORMAT.title;
  if ("company" in raw) out.company = str(raw.company, 160).trim();
  if ("address" in raw) out.address = str(raw.address, 400).trim();
  if ("email" in raw) out.email = str(raw.email, 160).trim();
  if ("show_logo" in raw) out.show_logo = !!raw.show_logo;
  if ("tax_on" in raw) out.tax_on = !!raw.tax_on;
  if ("tax_name" in raw) out.tax_name = str(raw.tax_name, 20).trim() || "VAT";
  if ("tax_pct" in raw) out.tax_pct = Math.max(0, Math.min(50, Number(raw.tax_pct) || 0));
  if ("tax_no" in raw) out.tax_no = str(raw.tax_no, 60).trim();
  if ("status_line" in raw) out.status_line = str(raw.status_line, 160).trim();
  if ("show_discount" in raw) out.show_discount = !!raw.show_discount;
  if ("show_fee" in raw) out.show_fee = !!raw.show_fee;
  if ("footer" in raw) out.footer = str(raw.footer, 300).trim();
  if ("extras" in raw && Array.isArray(raw.extras)) {
    out.extras = (raw.extras as InvoiceExtraField[])
      .slice(0, 12)
      .map((x) => ({ label: str(x?.label, 60).trim(), value: str(x?.value, 200).trim(), place: PLACES.includes(x?.place) ? x.place : "bottom" }))
      .filter((x) => x.label || x.value);
  }
  return out;
}

export function resolveInvoiceFormat(settings: Pick<PlatformSettings, "invoice" | "billing">, country: string | null | undefined): ResolvedInvoiceFormat {
  const base = { ...DEFAULT_INVOICE_FORMAT, ...cleanInvoiceFormat(settings.invoice?.format) };
  const own = country ? cleanInvoiceFormat(settings.invoice?.countries?.[country.toUpperCase()]) : {};
  const f: InvoiceFormat = { ...base, ...own };
  const b = settings.billing;
  const company = f.company || b.company_name || COMPANY_FALLBACK;
  const address = f.address || b.address || "";
  const taxNo = f.tax_no || (f.tax_on ? b.tax_id : "") || "";
  return { ...f, company, address, tax_no: taxNo, effectiveTaxPct: f.tax_on ? f.tax_pct : 0 };
}

/** The extra fields printed at one place on the invoice. */
export const extrasAt = (f: InvoiceFormat, place: InvoiceExtraPlace) => f.extras.filter((x) => x.place === place);
