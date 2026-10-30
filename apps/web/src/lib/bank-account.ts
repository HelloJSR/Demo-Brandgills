import type { PlatformSettings } from "@brandgills/shared";

export interface BankAccount {
  holder: string;
  iban: string;
  bic: string;
  bank: string;
  address: string;
}

/** BrandGills' bank account, as set in Admin → Settings → Billing & invoices. */
export function bankAccountOf(settings: PlatformSettings): BankAccount {
  const b = settings.billing;
  return { holder: b.bank_account_holder, iban: b.bank_iban, bic: b.bank_bic, bank: b.bank_name, address: b.bank_address };
}

/** IBAN in groups of four, the way banks print it. */
export const formatIbanGroups = (iban: string) => iban.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();
