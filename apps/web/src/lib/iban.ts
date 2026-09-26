// IBAN / SWIFT checks for international payouts. Structural only (ISO 13616
// mod-97 checksum and BIC shape) — it proves the number is well-formed, not
// that the account exists.

export function normalizeIban(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

export function isValidIban(raw: string): boolean {
  const iban = normalizeIban(raw);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let rem = 0;
  for (const ch of rearranged) {
    const v = ch >= "A" && ch <= "Z" ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of v) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1;
}

export function isValidSwift(raw: string): boolean {
  return /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(raw.replace(/\s+/g, "").toUpperCase());
}

/** "AE07 •••• 1234" style, for showing a saved IBAN. */
export function maskIban(raw: string | null | undefined): string {
  const iban = normalizeIban(raw ?? "");
  return iban.length > 8 ? `${iban.slice(0, 4)} •••• ${iban.slice(-4)}` : iban;
}

/** Groups of four for display: "AE07 0331 2345 6789 0123 456". */
export function formatIban(raw: string | null | undefined): string {
  return normalizeIban(raw ?? "").replace(/(.{4})/g, "$1 ").trim();
}
