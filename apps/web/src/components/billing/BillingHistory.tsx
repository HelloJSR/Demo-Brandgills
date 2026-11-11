"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DatePicker } from "@/components/ui/DatePicker";
import { fmtCurrencyLocalized } from "@/lib/currency";
import type { BillingKind, BillingRow } from "@/lib/billing";

// Billing history: filter by type, search, export. Amounts show in the
// viewer's own currency (stored as INR).

type Filter = "all" | "purchases" | "wallet" | "payouts" | "refunds";

const FILTERS: { key: Filter; label: string; kinds: BillingKind[] }[] = [
  { key: "all", label: "All", kinds: [] },
  { key: "purchases", label: "Plans & credits", kinds: ["membership", "credits"] },
  { key: "wallet", label: "Wallet & secured funds", kinds: ["wallet", "escrow", "other"] },
  { key: "payouts", label: "Payouts & withdrawals", kinds: ["payout", "withdrawal"] },
  { key: "refunds", label: "Refunds", kinds: ["refund"] },
];

const KIND_ICON: Record<BillingKind, IconName> = {
  membership: "loyalty",
  credits: "coin",
  wallet: "wallet",
  escrow: "lock",
  payout: "trendUp",
  withdrawal: "download",
  refund: "refresh",
  other: "settings",
};

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function BillingHistory({ rows, country, portal }: { rows: BillingRow[]; country: string | null; portal: "brand" | "creator" }) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState("newest");
  const money = (inr: number) => fmtCurrencyLocalized(Math.abs(inr), country);

  const kinds = FILTERS.find((f) => f.key === filter)?.kinds ?? [];
  const query = q.trim().toLowerCase();
  const shown = rows
    .filter((r) => {
      if (kinds.length && !kinds.includes(r.kind)) return false;
      if (query && !`${r.title} ${r.description} ${r.invoice ?? ""}`.toLowerCase().includes(query)) return false;
      const day = r.date.slice(0, 10);
      if (from && day < from) return false;
      if (to && day > to) return false;
      return true;
    })
    .sort((a, b) => {
      if (sort === "oldest") return a.date.localeCompare(b.date);
      if (sort === "amount_high") return Math.abs(b.amountInr) - Math.abs(a.amountInr);
      if (sort === "amount_low") return Math.abs(a.amountInr) - Math.abs(b.amountInr);
      return b.date.localeCompare(a.date);
    });
  const count = (f: (typeof FILTERS)[number]) => (f.kinds.length ? rows.filter((r) => f.kinds.includes(r.kind)).length : rows.length);

  return (
    <section className="bl-history card">
      <div className="bl-history-head">
        <div>
          <h3>Billing history</h3>
          <span>Every payment, purchase and payout on your account.</span>
        </div>
        <div className="bl-history-tools">
          <label className="bl-search">
            <Icon name="search" size={14} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search description or invoice no…" aria-label="Search billing history" />
          </label>
          <ExportCsvButton
            filename="billing-history.csv"
            headers={["Date", "Type", "Description", "Amount", "Direction", "Platform fee", "Document", "Status"]}
            rows={shown.map((r) => [fmtDay(r.date), r.title, r.description, money(r.amountInr), r.amountInr >= 0 ? "In" : "Out", r.feeInr ? money(r.feeInr) : "", r.doc?.number ?? "", r.status])}
          />
        </div>
      </div>

      <div className="bl-filters ag-filters">
        <div className="ag-filter ag-date">
          <DatePicker name="bl_from" value={from} onChange={setFrom} max={to || undefined} placeholder="From date" />
        </div>
        <div className="ag-filter ag-date">
          <DatePicker name="bl_to" value={to} onChange={setTo} min={from || undefined} placeholder="To date" />
        </div>
        <div className="ag-filter">
          <CustomSelect
            ariaLabel="Sort"
            value={sort}
            onChange={setSort}
            options={[
              { value: "newest", label: "Newest first" },
              { value: "oldest", label: "Oldest first" },
              { value: "amount_high", label: "Amount: high to low" },
              { value: "amount_low", label: "Amount: low to high" },
            ]}
          />
        </div>
        {(from || to) && (
          <button
            type="button"
            className="fx-clear"
            onClick={() => {
              setFrom("");
              setTo("");
            }}
          >
            Clear dates
          </button>
        )}
      </div>

      <div className="bl-tabs" role="tablist">
        {FILTERS.map((f) => (
          <button type="button" role="tab" key={f.key} aria-selected={filter === f.key} className={filter === f.key ? "active" : ""} onClick={() => setFilter(f.key)}>
            {f.label} <em>{count(f)}</em>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="bl-empty">
          <span>
            <Icon name="list" size={22} />
          </span>
          <b>{rows.length ? "Nothing matches" : "No billing activity yet"}</b>
          <small>{rows.length ? "Try another filter or search." : "Memberships, credit packs, top-ups and payouts will appear here."}</small>
        </div>
      ) : (
        <div className="bl-table-wrap">
          <table className="bl-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Details</th>
                <th>Invoice / receipt</th>
                <th>Status</th>
                <th className="num">Amount</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className={r.doc ? "clickable" : undefined} onClick={r.doc ? () => router.push(`/${portal}/billing/${r.id}`) : undefined}>
                  <td className="bl-date">{fmtDay(r.date)}</td>
                  <td>
                    <div className="bl-detail">
                      <span className={`bl-kind k-${r.kind}`}>
                        <Icon name={KIND_ICON[r.kind]} size={14} />
                      </span>
                      <span>
                        <b>{r.title}</b>
                        <small>{r.description}</small>
                      </span>
                    </div>
                  </td>
                  <td>
                    {r.doc ? (
                      <span className="bl-doc">
                        <code className="bl-inv">{r.doc.number}</code>
                        <small>{r.doc.type === "invoice" ? "Invoice" : "Receipt"}</small>
                      </span>
                    ) : (
                      <span className="bl-muted">—</span>
                    )}
                  </td>
                  <td>
                    <span className={`bl-status s-${r.status.toLowerCase()}`}>{r.status}</span>
                  </td>
                  <td className="num">
                    <b className={r.amountInr >= 0 ? "bl-in" : "bl-out"}>
                      {r.amountInr >= 0 ? "+" : "−"}
                      {money(r.amountInr)}
                    </b>
                    {r.feeInr ? <small className="bl-fee">Fee {money(r.feeInr)}</small> : null}
                  </td>
                  <td className="bl-actions" onClick={(e) => e.stopPropagation()}>
                    {r.doc && (
                      <>
                        <Link href={`/${portal}/billing/${r.id}`} className="bl-act" title={`View ${r.doc.type}`}>
                          <Icon name="eye" size={14} />
                        </Link>
                        <Link href={`/${portal}/billing/${r.id}?download=1`} className="bl-act" title="Download PDF">
                          <Icon name="download" size={14} />
                        </Link>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
