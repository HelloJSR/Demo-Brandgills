"use client";

import { useMemo, useState } from "react";
import { ApplicationReviewRow } from "@/components/campaigns/ApplicationReviewRow";
import { EmptyState } from "@/components/ui/EmptyState";
import { DatePicker } from "@/components/ui/DatePicker";
import { Icon } from "@/components/icons/Icon";
import { fmtDate } from "@/lib/format";
import type { ApplicationStatus } from "@brandgills/shared";

export interface ApplicationCardData {
  id: string;
  creatorId: string;
  creatorName: string;
  /** Access Control: creatorName is masked until the creator is unlocked. */
  nameLocked?: boolean;
  /** Credits approving will spend to reveal the creator (0 when already revealed). */
  unlockCost?: number;
  campaignTitle: string;
  quote: number | null;
  notes: string | null;
  status: ApplicationStatus;
  appliedAtISO: string;
  avatarUrl: string | null;
  verified: boolean;
  profileHref: string | null;
  collaborationId: string | null;
  tags: string[];
}

type SortBy = "newest" | "oldest" | "rate_high" | "rate_low";

const SORT_OPTIONS: { value: SortBy; label: string }[] = [
  { value: "newest", label: "Newest First" },
  { value: "oldest", label: "Oldest First" },
  { value: "rate_high", label: "Requested Rate: High to Low" },
  { value: "rate_low", label: "Requested Rate: Low to High" },
];

function sortRows(rows: ApplicationCardData[], sortBy: SortBy): ApplicationCardData[] {
  const sorted = [...rows];
  switch (sortBy) {
    case "oldest":
      sorted.sort((a, b) => a.appliedAtISO.localeCompare(b.appliedAtISO));
      break;
    case "rate_high":
      sorted.sort((a, b) => (b.quote ?? -1) - (a.quote ?? -1));
      break;
    case "rate_low":
      sorted.sort((a, b) => (a.quote ?? Infinity) - (b.quote ?? Infinity));
      break;
    default:
      sorted.sort((a, b) => b.appliedAtISO.localeCompare(a.appliedAtISO));
  }
  return sorted;
}

export function ApplicationsBoard({ rows, country }: { rows: ApplicationCardData[]; country: string | null }) {
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("newest");
  const [tab, setTab] = useState<"pending" | "reviewed">("pending");

  const hasActiveFilters = !!(search.trim() || dateFrom || dateTo || sortBy !== "newest");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (q) {
        const haystack = `${r.creatorName} ${r.campaignTitle} ${r.notes ?? ""}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      const appliedDate = r.appliedAtISO.slice(0, 10);
      if (dateFrom && appliedDate < dateFrom) return false;
      if (dateTo && appliedDate > dateTo) return false;
      return true;
    });
  }, [rows, search, dateFrom, dateTo]);

  const pending = useMemo(() => sortRows(filtered.filter((r) => r.status === "applied" || r.status === "under_review"), sortBy), [filtered, sortBy]);
  const reviewed = useMemo(() => sortRows(filtered.filter((r) => r.status !== "applied" && r.status !== "under_review"), sortBy), [filtered, sortBy]);

  function clearFilters() {
    setSearch("");
    setDateFrom("");
    setDateTo("");
    setSortBy("newest");
  }

  return (
    <>
      <div className="fx-bar app-fx-bar mb-16">
        <label className="fx-search">
          <Icon name="search" size={16} />
          <input placeholder="Search by creator name or message…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search applications" />
          {search && (
            <button type="button" onClick={() => setSearch("")} aria-label="Clear search">
              <Icon name="close" size={12} />
            </button>
          )}
        </label>
        <div className="app-filter-dates">
          <span className="app-filter-dates-label">
            <Icon name="calendar" size={13} /> Applied
          </span>
          <DatePicker name="applied_from" placeholder="From" defaultValue={dateFrom} onChange={setDateFrom} />
          <span className="app-filter-dates-sep">–</span>
          <DatePicker name="applied_to" placeholder="To" defaultValue={dateTo} onChange={setDateTo} />
        </div>
        <select className="app-filter-sort" value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)}>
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

      <div className="fx-bar mb-16">
        <div className="fx-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "pending"} className={tab === "pending" ? "active" : ""} onClick={() => setTab("pending")}>
            <Icon name="clock" size={13} /> Pending Review <span>{pending.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === "reviewed"} className={tab === "reviewed" ? "active" : ""} onClick={() => setTab("reviewed")}>
            <Icon name="checkCircle" size={13} /> Reviewed <span>{reviewed.length}</span>
          </button>
        </div>
      </div>

      {tab === "pending" && (
      <div className="card mb-16">
        <div className="app-section-header">
          <span className="app-section-icon pending">
            <Icon name="clock" size={16} />
          </span>
          <div>
            <h3>Pending Review ({pending.length})</h3>
            <p>New applications waiting for your approval.</p>
          </div>
        </div>
        {pending.length === 0 ? (
          <EmptyState
            icon="users"
            title={hasActiveFilters ? "No matching applications" : "No pending applications"}
            desc={
              hasActiveFilters
                ? "Try a different search term or widen the date range."
                : "Applications to your campaign briefs will show up here for you to approve or reject."
            }
            compact
          />
        ) : (
          <div className="application-list">
            {pending.map((r) => (
              <ApplicationReviewRow
                key={r.id}
                applicationId={r.id}
                creatorId={r.creatorId}
                creatorName={r.creatorName}
                nameLocked={r.nameLocked}
                unlockCost={r.unlockCost}
                campaignTitle={r.campaignTitle}
                quote={r.quote ? String(r.quote) : null}
                notes={r.notes}
                status={r.status}
                appliedAt={fmtDate(r.appliedAtISO)}
                avatarUrl={r.avatarUrl}
                verified={r.verified}
                profileHref={r.profileHref}
                collaborationId={r.collaborationId}
                tags={r.tags}
                country={country}
              />
            ))}
          </div>
        )}
      </div>
      )}

      {tab === "reviewed" && (
        <div className="card">
          <div className="app-section-header">
            <span className="app-section-icon done">
              <Icon name="checkCircle" size={16} />
            </span>
            <div>
              <h3>Reviewed ({reviewed.length})</h3>
              <p>Applications you have already reviewed.</p>
            </div>
          </div>
          {reviewed.length === 0 ? (
            <EmptyState
              icon="checkCircle"
              title={hasActiveFilters ? "No matching applications" : "Nothing reviewed yet"}
              desc={hasActiveFilters ? "Try a different search term or widen the date range." : "Applications you approve or decline will show up here."}
              compact
            />
          ) : (
            <div className="application-list">
              {reviewed.map((r) => (
                <ApplicationReviewRow
                  key={r.id}
                  applicationId={r.id}
                  creatorId={r.creatorId}
                  creatorName={r.creatorName}
                  nameLocked={r.nameLocked}
                  unlockCost={r.unlockCost}
                  campaignTitle={r.campaignTitle}
                  quote={r.quote ? String(r.quote) : null}
                  notes={r.notes}
                  status={r.status}
                  appliedAt={fmtDate(r.appliedAtISO)}
                  avatarUrl={r.avatarUrl}
                  verified={r.verified}
                  profileHref={r.profileHref}
                  collaborationId={r.collaborationId}
                  tags={r.tags}
                  country={country}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
