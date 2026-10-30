"use client";

import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { formatIbanGroups, type BankAccount } from "@/lib/bank-account";

// BrandGills' bank account (Admin → Settings → Billing & invoices), with a
// copy button on each value so nobody has to retype an IBAN.
export function BankDetails({ account, title, note }: { account: BankAccount; title?: string; note?: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const rows: { key: string; label: string; value: string; copy?: string }[] = [
    { key: "holder", label: "Account holder", value: account.holder },
    { key: "iban", label: "IBAN", value: formatIbanGroups(account.iban), copy: account.iban.replace(/\s+/g, "") },
    { key: "bic", label: "BIC / SWIFT", value: account.bic },
    { key: "bank", label: "Bank", value: account.bank },
    { key: "address", label: "Bank address", value: account.address },
  ].filter((r) => r.value);

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
    } catch {
      // Clipboard blocked — the value is still on screen to select.
    }
  };

  return (
    <div className="bank-details">
      {title && <b className="bank-details-title">{title}</b>}
      <dl>
        {rows.map((r) => (
          <div key={r.key}>
            <dt>{r.label}</dt>
            <dd>
              <span>{r.value}</span>
              {r.key !== "address" && (
                <button type="button" className="icon-btn" aria-label={`Copy ${r.label}`} title={`Copy ${r.label}`} onClick={() => copy(r.key, r.copy ?? r.value)}>
                  <Icon name={copied === r.key ? "check" : "copy"} size={13} />
                </button>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {note && <p className="bank-details-note">{note}</p>}
    </div>
  );
}
