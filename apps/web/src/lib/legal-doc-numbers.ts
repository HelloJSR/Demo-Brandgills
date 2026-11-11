// Which document numbers an agreement names its parties by. Pure, so it can be tested on its own.
// Only registration / permit numbers are used; personal ID numbers (Emirates ID, Aadhaar,
// passport…) never appear on an agreement.

/** Business registration, in the order to prefer it. */
export const BRAND_LICENSE_KEYS = ["trade_license", "business_registration", "incorporation", "gst", "company_pan", "vat_trn", "tax_registration"];
/** The influencer / advertiser permit a creator holds. */
export const CREATOR_PERMIT_KEYS = ["advertiser_permit", "asci_cert"];

export interface LegalDoc {
  label: string;
  number: string;
}

export interface DocRow {
  doc_key: string;
  label: string;
  doc_number: string | null;
}

/** The first of `keys` (in that order) the person uploaded with a number. */
export function pickLegalDoc(rows: DocRow[], keys: string[]): LegalDoc | null {
  for (const key of keys) {
    const row = rows.find((r) => r.doc_key === key && r.doc_number?.trim());
    if (row) return { label: row.label, number: row.doc_number!.trim() };
  }
  return null;
}
