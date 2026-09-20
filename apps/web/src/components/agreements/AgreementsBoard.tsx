"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { DatePicker } from "@/components/ui/DatePicker";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate, initialsOf, truncateWords } from "@/lib/format";
import type { AgreementRow, AgreementDisplayStatus } from "@/lib/agreement-data";

const STATUS_LABEL: Record<AgreementDisplayStatus, string> = {
  draft: "Draft",
  awaiting_signature: "Awaiting Signature",
  active: "Active",
  completed: "Completed",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

const STATUS_TONE: Record<AgreementDisplayStatus, "neutral" | "warning" | "success" | "gold" | "danger"> = {
  draft: "neutral",
  awaiting_signature: "warning",
  active: "success",
  completed: "gold",
  rejected: "danger",
  cancelled: "danger",
};

const TABS: { key: "all" | AgreementDisplayStatus; label: string }[] = [
  { key: "all", label: "All" },
  { key: "draft", label: "Draft" },
  { key: "awaiting_signature", label: "Awaiting Signature" },
  { key: "active", label: "Active" },
  { key: "completed", label: "Completed" },
  { key: "rejected", label: "Rejected" },
  { key: "cancelled", label: "Cancelled" },
];

type SortBy = "newest" | "oldest" | "amount_high" | "amount_low";
const SORT_OPTIONS: { value: SortBy; label: string }[] = [
  { value: "newest", label: "Newest First" },
  { value: "oldest", label: "Oldest First" },
  { value: "amount_high", label: "Amount: High to Low" },
  { value: "amount_low", label: "Amount: Low to High" },
];

export function AgreementsBoard({
  agreements,
  country,
  basePath,
  partyLabel,
}: {
  agreements: AgreementRow[];
  country: string | null;
  basePath: string;
  partyLabel: string;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("all");
  const [sort, setSort] = useState<SortBy>("newest");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const hasActiveFilters = !!(search.trim() || dateFrom || dateTo);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let rows = tab === "all" ? agreements : agreements.filter((a) => a.displayStatus === tab);
    if (q) {
      rows = rows.filter((a) => `${a.otherPartyName} ${a.campaignTitle ?? ""}`.toLowerCase().includes(q));
    }
    if (dateFrom) rows = rows.filter((a) => a.createdAt.slice(0, 10) >= dateFrom);
    if (dateTo) rows = rows.filter((a) => a.createdAt.slice(0, 10) <= dateTo);
    return [...rows].sort((a, b) => {
      if (sort === "amount_high") return Number(b.amount ?? 0) - Number(a.amount ?? 0);
      if (sort === "amount_low") return Number(a.amount ?? 0) - Number(b.amount ?? 0);
      if (sort === "oldest") return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [agreements, tab, search, dateFrom, dateTo, sort]);

  function clearFilters() {
    setSearch("");
    setDateFrom("");
    setDateTo("");
  }

  return (
    <div>
      <div className="deliv-toolbar mb-16">
        <div className="deliv-filter-tabs">
          {TABS.map((t) => (
            <button type="button" key={t.key} className={tab === t.key ? "active" : ""} onClick={() => setTab(t.key)}>
              {t.label} ({t.key === "all" ? agreements.length : agreements.filter((a) => a.displayStatus === t.key).length})
            </button>
          ))}
        </div>
      </div>

      <div className="card app-filter-bar mb-16">
        <div className="app-filter-search">
          <Icon name="search" size={14} />
          <input type="text" placeholder={`Search by ${partyLabel.toLowerCase()} or campaign…`} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="app-filter-dates">
          <span className="app-filter-dates-label">
            <Icon name="calendar" size={13} /> Created
          </span>
          <DatePicker name="created_from" placeholder="From" defaultValue={dateFrom} onChange={setDateFrom} />
          <span className="app-filter-dates-sep">–</span>
          <DatePicker name="created_to" placeholder="To" defaultValue={dateTo} onChange={setDateTo} />
        </div>
        <select className="app-filter-sort" value={sort} onChange={(e) => setSort(e.target.value as SortBy)}>
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {hasActiveFilters && (
          <button type="button" className="app-filter-clear" onClick={clearFilters}>
            <Icon name="close" size={12} /> Clear
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon="agreement"
            title="No agreements here"
            desc={hasActiveFilters ? "Try a different search term or widen the date range." : "Try a different tab, or check back once a negotiation is accepted."}
            compact
          />
        </div>
      ) : (
        <div className="agreement-list">
          {filtered.map((a) => (
            <div className="agreement-card" key={a.id}>
              <div className="agreement-card-number">{a.contractId}</div>

              <div className="agreement-card-identity">
                <div className="avatar sz-40">
                  {a.otherPartyAvatarUrl ? <Image src={a.otherPartyAvatarUrl} alt={a.otherPartyName} fill sizes="40px" /> : initialsOf(a.otherPartyName)}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div className="fw-600">{a.otherPartyName}</div>
                  {a.otherPartyCategory && <div className="text-xs text-muted">{a.otherPartyCategory}</div>}
                </div>
              </div>

              <div className="agreement-card-body">
                <div className="agreement-card-campaign">
                  <Icon name="campaigns" size={12} />
                  <span>{a.campaignTitle || "Direct invite"}</span>
                  {a.platform && <span className="badge-platform">{a.platform}</span>}
                </div>
                <div className="agreement-card-deliverables">
                  {a.deliverablesText ? truncateWords(a.deliverablesText, 16) : <em>Deliverables not finalized yet</em>}
                </div>
              </div>

              <div className="agreement-card-stat">
                <span>Deadline</span>
                <b>{a.deadline ? fmtDate(a.deadline) : "TBD"}</b>
              </div>

              <div className="agreement-card-stat align-right">
                <span>Amount</span>
                <b>{fmtCurrencyLocalized(a.amount, country)}</b>
              </div>

              <div className="agreement-card-actions">
                <span className={`badge badge-${STATUS_TONE[a.displayStatus]}`}>{STATUS_LABEL[a.displayStatus]}</span>
                <Link href={`${basePath}/${a.id}`} className="btn btn-secondary btn-sm">
                  View
                </Link>
              </div>

              <div className="agreement-card-meta">
                <div>
                  <span>Payment Terms</span>
                  <b>{a.paymentTerms || "Not set"}</b>
                </div>
                <div>
                  <span>Usage Rights</span>
                  <b>{a.usageRights || "Not set"}</b>
                </div>
                <div>
                  <span>Created</span>
                  <b>{fmtDate(a.createdAt)}</b>
                </div>
                <div className="agreement-card-sig-status">
                  <span className={`agreement-sig-pill${a.signedBrandAt ? " signed" : ""}`}>
                    <Icon name={a.signedBrandAt ? "checkCircle" : "clock"} size={11} /> Brand {a.signedBrandAt ? "Signed" : "Pending"}
                  </span>
                  <span className={`agreement-sig-pill${a.signedCreatorAt ? " signed" : ""}`}>
                    <Icon name={a.signedCreatorAt ? "checkCircle" : "clock"} size={11} /> Creator {a.signedCreatorAt ? "Signed" : "Pending"}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
