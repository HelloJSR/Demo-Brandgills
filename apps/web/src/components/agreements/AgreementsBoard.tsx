"use client";

import { useState } from "react";
import Link from "next/link";
import { DataTable } from "@/components/ui/DataTable";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import type { AgreementRow, AgreementDisplayStatus } from "@/lib/agreement-data";

const STATUS_LABEL: Record<AgreementDisplayStatus, string> = {
  draft: "Draft",
  awaiting_signature: "Awaiting Signature",
  active: "Active",
  completed: "Completed",
  cancelled: "Cancelled",
};

const STATUS_TONE: Record<AgreementDisplayStatus, "neutral" | "warning" | "success" | "gold" | "danger"> = {
  draft: "neutral",
  awaiting_signature: "warning",
  active: "success",
  completed: "gold",
  cancelled: "danger",
};

const TABS: { key: "all" | AgreementDisplayStatus; label: string }[] = [
  { key: "all", label: "All" },
  { key: "draft", label: "Draft" },
  { key: "awaiting_signature", label: "Awaiting Signature" },
  { key: "active", label: "Active" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
];

export function AgreementsBoard({ agreements, country }: { agreements: AgreementRow[]; country: string | null }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("all");
  const filtered = tab === "all" ? agreements : agreements.filter((a) => a.displayStatus === tab);

  return (
    <div>
      <div className="deliv-filter-tabs mb-16">
        {TABS.map((t) => (
          <button type="button" key={t.key} className={tab === t.key ? "active" : ""} onClick={() => setTab(t.key)}>
            {t.label} ({t.key === "all" ? agreements.length : agreements.filter((a) => a.displayStatus === t.key).length})
          </button>
        ))}
      </div>

      <div className="table-wrap">
        <DataTable
          columns={[
            { label: "Brand", render: (a: AgreementRow) => <span className="fw-600">{a.brandName}</span> },
            { label: "Campaign", render: (a) => a.campaignTitle || "—" },
            { label: "Amount", render: (a) => fmtCurrencyLocalized(a.amount, country) },
            { label: "Status", render: (a) => <span className={`badge badge-${STATUS_TONE[a.displayStatus]}`}>{STATUS_LABEL[a.displayStatus]}</span> },
            { label: "Created", render: (a) => fmtDate(a.createdAt) },
            {
              label: "",
              render: (a) => (
                <Link href={`/creator/agreements/${a.id}`} className="btn btn-secondary btn-sm">
                  View
                </Link>
              ),
            },
          ]}
          rows={filtered}
          emptyTitle="No agreements here"
          emptyDesc="Try a different tab, or check back once a negotiation is accepted."
        />
      </div>
    </div>
  );
}
