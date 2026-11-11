"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { DataTable } from "@/components/ui/DataTable";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DatePicker } from "@/components/ui/DatePicker";
import { Icon } from "@/components/icons/Icon";
import { currencyForCountry, fmtCurrencyLocalized, localToInr } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import type { PaymentRow, PaymentStatus } from "@/lib/payments-data";

const TABS: { key: "all" | PaymentStatus; label: string }[] = [
  { key: "all", label: "All" },
  { key: "Pending", label: "Pending" },
  { key: "Funds Secured", label: "Funds Secured" },
  { key: "Released", label: "Released" },
  { key: "Cancelled", label: "Cancelled" },
];

const STATUS_TONE: Record<PaymentStatus, "neutral" | "warning" | "success" | "danger"> = {
  Pending: "neutral",
  "Funds Secured": "warning",
  Released: "success",
  Cancelled: "danger",
};

const SORT_OPTIONS = [
  { value: "recent", label: "Latest activity" },
  { value: "amount_high", label: "Amount: high to low" },
  { value: "amount_low", label: "Amount: low to high" },
  { value: "creator", label: "Creator A–Z" },
];

/** The date a payment row last moved: released, else secured. */
const lastDate = (p: PaymentRow) => (p.releasedAt ?? p.escrowFundedAt ?? "").slice(0, 10);

export function PaymentsBoard({ payments, country }: { payments: PaymentRow[]; country: string | null }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("recent");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
  const cur = currencyForCountry(country);
  const hasMore = !!(q || from || to || minAmount || maxAmount);
  const clearMore = () => {
    setQ("");
    setFrom("");
    setTo("");
    setMinAmount("");
    setMaxAmount("");
  };

  // Search, dates (when the payment was secured or released) and amount (typed in the viewer's currency).
  const searched = useMemo(() => {
    const query = q.trim().toLowerCase();
    const minInr = minAmount ? localToInr(Number(minAmount), country) : null;
    const maxInr = maxAmount ? localToInr(Number(maxAmount), country) : null;
    return payments.filter((p) => {
      if (query && !`${p.creatorName} ${p.campaignTitle ?? "direct collaboration"}`.toLowerCase().includes(query)) return false;
      const day = lastDate(p);
      if ((from || to) && !day) return false;
      if (from && day < from) return false;
      if (to && day > to) return false;
      if (minInr != null && p.amount < minInr) return false;
      if (maxInr != null && p.amount > maxInr) return false;
      return true;
    });
  }, [payments, q, from, to, minAmount, maxAmount, country]);

  const filtered = useMemo(() => {
    const rows = tab === "all" ? searched : searched.filter((p) => p.paymentStatus === tab);
    return [...rows].sort((a, b) => {
      if (sort === "amount_high") return b.amount - a.amount;
      if (sort === "amount_low") return a.amount - b.amount;
      if (sort === "creator") return a.creatorName.localeCompare(b.creatorName);
      return lastDate(b).localeCompare(lastDate(a));
    });
  }, [searched, tab, sort]);

  return (
    <div>
      <div className="fx-bar fx-inline mb-16">
        <div className="fx-bar-row">
          <label className="fx-search">
            <Icon name="search" size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by creator or campaign…" aria-label="Search payments" />
            {q && (
              <button type="button" onClick={() => setQ("")} aria-label="Clear search">
                <Icon name="close" size={12} />
              </button>
            )}
          </label>
          <div className="fx-sort">
            <Icon name="filter" size={13} />
            <CustomSelect ariaLabel="Sort" value={sort} onChange={setSort} options={SORT_OPTIONS} />
          </div>
        </div>
        <div className="fx-bar-row wrap ag-filters">
          <div className="ag-filter ag-date">
            <DatePicker name="pay_from" value={from} onChange={setFrom} max={to || undefined} placeholder="From date" />
          </div>
          <div className="ag-filter ag-date">
            <DatePicker name="pay_to" value={to} onChange={setTo} min={from || undefined} placeholder="To date" />
          </div>
          <input className="ag-amount" type="number" min="0" inputMode="decimal" value={minAmount} onChange={(e) => setMinAmount(e.target.value)} placeholder={`Min ${cur.code}`} aria-label="Minimum amount" />
          <input className="ag-amount" type="number" min="0" inputMode="decimal" value={maxAmount} onChange={(e) => setMaxAmount(e.target.value)} placeholder={`Max ${cur.code}`} aria-label="Maximum amount" />
          {hasMore && (
            <button type="button" className="fx-clear" onClick={clearMore}>
              Clear filters
            </button>
          )}
        </div>
        <div className="fx-bar-row wrap">
          <div className="fx-tabs" role="tablist">
            {TABS.map((t) => (
              <button type="button" role="tab" aria-selected={tab === t.key} key={t.key} className={tab === t.key ? "active" : ""} onClick={() => setTab(t.key)}>
                {t.label} <span>{t.key === "all" ? searched.length : searched.filter((p) => p.paymentStatus === t.key).length}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="table-wrap">
        <DataTable
          columns={[
            { label: "Creator", render: (p: PaymentRow) => <span className="fw-600">{p.creatorName}</span> },
            { label: "Campaign", render: (p) => p.campaignTitle || "Direct Collaboration" },
            { label: "Agreed Amount", render: (p) => fmtCurrencyLocalized(p.amount, country) },
            { label: "Status", render: (p) => <span className={`badge badge-${STATUS_TONE[p.paymentStatus]}`}>{p.paymentStatus}</span> },
            { label: "Funds Secured", render: (p) => (p.escrowFundedAt ? fmtDate(p.escrowFundedAt) : "—") },
            {
              label: "Released",
              render: (p) => (p.releasedAt ? `${fmtCurrencyLocalized(p.releasedAmount ?? 0, country)} · ${fmtDate(p.releasedAt)}` : "—"),
            },
            {
              label: "",
              render: (p) => (
                <Link href={`/brand/collaborations/${p.collaborationId}`} className="btn btn-secondary btn-sm">
                  View
                </Link>
              ),
            },
          ]}
          rows={filtered}
          emptyTitle={hasMore ? "No matches" : "No payments here"}
          emptyDesc={hasMore ? "Try another search or clear the filters." : "Try a different tab, or check back once a collaboration has its funds secured."}
        />
      </div>
    </div>
  );
}
