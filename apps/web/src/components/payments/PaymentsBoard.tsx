"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { DataTable } from "@/components/ui/DataTable";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import type { PaymentRow, PaymentStatus } from "@/lib/payments-data";

const TABS: { key: "all" | PaymentStatus; label: string }[] = [
  { key: "all", label: "All" },
  { key: "Pending", label: "Pending" },
  { key: "Escrow Funded", label: "Escrow Funded" },
  { key: "Released", label: "Released" },
  { key: "Cancelled", label: "Cancelled" },
];

const STATUS_TONE: Record<PaymentStatus, "neutral" | "warning" | "success" | "danger"> = {
  Pending: "neutral",
  "Escrow Funded": "warning",
  Released: "success",
  Cancelled: "danger",
};

export function PaymentsBoard({ payments, country }: { payments: PaymentRow[]; country: string | null }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("all");

  const filtered = useMemo(() => (tab === "all" ? payments : payments.filter((p) => p.paymentStatus === tab)), [payments, tab]);

  return (
    <div>
      <div className="deliv-filter-tabs mb-16">
        {TABS.map((t) => (
          <button type="button" key={t.key} className={tab === t.key ? "active" : ""} onClick={() => setTab(t.key)}>
            {t.label} ({t.key === "all" ? payments.length : payments.filter((p) => p.paymentStatus === t.key).length})
          </button>
        ))}
      </div>

      <div className="table-wrap">
        <DataTable
          columns={[
            { label: "Creator", render: (p: PaymentRow) => <span className="fw-600">{p.creatorName}</span> },
            { label: "Campaign", render: (p) => p.campaignTitle || "Direct Collaboration" },
            { label: "Agreed Amount", render: (p) => fmtCurrencyLocalized(p.amount, country) },
            { label: "Status", render: (p) => <span className={`badge badge-${STATUS_TONE[p.paymentStatus]}`}>{p.paymentStatus}</span> },
            { label: "Escrow Funded", render: (p) => (p.escrowFundedAt ? fmtDate(p.escrowFundedAt) : "—") },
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
          emptyTitle="No payments here"
          emptyDesc="Try a different tab, or check back once a collaboration reaches escrow funding."
        />
      </div>
    </div>
  );
}
