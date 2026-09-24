"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Icon } from "@/components/icons/Icon";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useGlobalSearch } from "@/components/shell/SearchContext";
import { initialsOf, fmtDate } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import type { AppliedCampaignRow, AppliedDisplayStatus } from "@/lib/applied-campaigns-data";

type ViewMode = "grid" | "table" | "kanban";

const TABS: { key: "all" | AppliedDisplayStatus; label: string }[] = [
  { key: "all", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "accepted", label: "Accepted" },
  { key: "rejected", label: "Rejected" },
  { key: "completed", label: "Completed" },
];

const KANBAN_COLUMNS: { key: AppliedDisplayStatus; label: string; tone: string }[] = [
  { key: "pending", label: "Pending", tone: "tone-warning" },
  { key: "accepted", label: "Accepted", tone: "tone-success" },
  { key: "completed", label: "Completed", tone: "tone-gold" },
  { key: "rejected", label: "Rejected", tone: "tone-danger" },
];

function StatusBadge({ status }: { status: AppliedDisplayStatus }) {
  if (status === "pending") return <span className="badge badge-warning">Waiting for Approval</span>;
  if (status === "accepted") return <span className="badge badge-success">Accepted</span>;
  if (status === "completed") return <span className="badge badge-gold">Completed</span>;
  return <span className="badge badge-neutral">Not Selected</span>;
}

function viewHrefFor(i: AppliedCampaignRow) {
  if ((i.displayStatus === "accepted" || i.displayStatus === "completed") && i.collaborationId) {
    return `/creator/collaborations/${i.collaborationId}`;
  }
  return `/creator/campaigns/${i.campaign.id}`;
}

const SORT_OPTIONS = [
  { label: "Recently Applied", value: "recent" },
  { label: "Budget: High to Low", value: "budget_high" },
  { label: "Deadline: Soonest", value: "deadline_soon" },
];

export function AppliedCampaignsBoard({ items, country }: { items: AppliedCampaignRow[]; country: string | null }) {
  const { query: search, setQuery: setSearch } = useGlobalSearch();
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("all");
  const [view, setView] = useState<ViewMode>("grid");
  const [sort, setSort] = useState("recent");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  function toggleExpanded(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const filtered = useMemo(() => {
    const rows = items.filter((i) => {
      if (tab !== "all" && i.displayStatus !== tab) return false;
      if (search) {
        const haystack = `${i.campaign.title} ${i.brandName} ${i.campaign.category ?? ""}`.toLowerCase();
        if (!haystack.includes(search.toLowerCase())) return false;
      }
      return true;
    });
    return [...rows].sort((a, b) => {
      if (sort === "budget_high") return Number(b.campaign.budget ?? 0) - Number(a.campaign.budget ?? 0);
      if (sort === "deadline_soon") {
        const ad = a.campaign.application_deadline ? new Date(a.campaign.application_deadline).getTime() : Infinity;
        const bd = b.campaign.application_deadline ? new Date(b.campaign.application_deadline).getTime() : Infinity;
        return ad - bd;
      }
      return new Date(b.appliedAt).getTime() - new Date(a.appliedAt).getTime();
    });
  }, [items, search, tab, sort]);

  return (
    <div>
      <div className="deliv-toolbar">
        <div className="deliv-filter-tabs">
          {TABS.map((t) => (
            <button type="button" key={t.key} className={tab === t.key ? "active" : ""} onClick={() => setTab(t.key)}>
              {t.label} ({t.key === "all" ? items.length : items.filter((i) => i.displayStatus === t.key).length})
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <div className="discovery-search-box">
            <Icon name="search" size={13} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search your applied campaigns…"
              aria-label="Search my collaborations"
            />
            {search && (
              <button type="button" className="discovery-search-clear" aria-label="Clear search" onClick={() => setSearch("")}>
                <Icon name="close" size={10} />
              </button>
            )}
          </div>
          <CustomSelect ariaLabel="Sort" value={sort} onChange={setSort} options={SORT_OPTIONS} />
          <div className="view-toggle">
            <button type="button" className={view === "grid" ? "active" : ""} onClick={() => setView("grid")}>
              Grid
            </button>
            <button type="button" className={view === "table" ? "active" : ""} onClick={() => setView("table")}>
              Table
            </button>
            <button type="button" className={view === "kanban" ? "active" : ""} onClick={() => setView("kanban")}>
              Kanban
            </button>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <div className="es-icon">
            <Icon name="send" size={26} />
          </div>
          <h3>No applications here</h3>
          <p>Try a different tab, or browse open collaborations to apply.</p>
        </div>
      ) : view === "grid" ? (
        <div className="card-grid-auto">
          {filtered.map((i) => {
            const c = i.campaign;
            const payoutPerCreator = c.budget ? Math.round(Number(c.budget) / Math.max(1, c.creator_slots)) : null;

            return (
              <div className="camp-card" key={i.applicationId}>
                <div className="camp-card-media" style={c.cover_url ? { backgroundImage: `url('${c.cover_url}')` } : undefined}>
                  {!c.cover_url && (
                    <span className="camp-media-fallback">
                      <span className="camp-media-fallback-badge">{initialsOf(i.brandName)}</span>
                    </span>
                  )}
                  <div className="camp-media-top">
                    {c.category && <span className="camp-media-tag">{c.category}</span>}
                    <StatusBadge status={i.displayStatus} />
                  </div>
                </div>

                <div className="camp-card-body">
                  <div className="camp-brand-name">{i.brandName}</div>
                  <div className="camp-title">{c.title}</div>
                  {c.description && (
                    <>
                      <p className={`camp-desc${expandedIds.has(i.applicationId) ? "" : " clamped"}`}>{c.description}</p>
                      {c.description.length > 160 && (
                        <button type="button" className="camp-desc-toggle" onClick={() => toggleExpanded(i.applicationId)}>
                          {expandedIds.has(i.applicationId) ? "Read less" : "Read more"}
                        </button>
                      )}
                    </>
                  )}

                  <div className="camp-quickrow">
                    <div>
                      <span>Budget</span>
                      <b>{fmtCurrencyLocalized(payoutPerCreator, country)} / creator</b>
                    </div>
                    <div>
                      <span>{i.quote ? "Your Quote" : "Deadline"}</span>
                      <b>{i.quote ? fmtCurrencyLocalized(i.quote, country) : c.application_deadline ? fmtDate(c.application_deadline) : "TBD"}</b>
                    </div>
                  </div>

                  <div className="camp-card-footer">
                    <span className="text-muted text-xs">Applied {fmtDate(i.appliedAt)}</span>
                    <Link href={viewHrefFor(i)} className="btn btn-secondary btn-sm">
                      View <Icon name="chevronRight" size={12} />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : view === "table" ? (
        <div className="table-wrap">
          <table className="dtable">
            <thead>
              <tr>
                <th>Brand</th>
                <th>Collaboration</th>
                <th>Budget</th>
                <th>Applied</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((i) => {
                const c = i.campaign;
                const payoutPerCreator = c.budget ? Math.round(Number(c.budget) / Math.max(1, c.creator_slots)) : null;
                return (
                  <tr key={i.applicationId}>
                    <td>
                      <div className="flex items-center gap-10">
                        <div className="avatar sz-36 disco-avatar">
                          {i.brandLogoUrl ? <Image src={i.brandLogoUrl} alt={i.brandName} fill sizes="36px" /> : initialsOf(i.brandName)}
                        </div>
                        <b>{i.brandName}</b>
                      </div>
                    </td>
                    <td>{c.title}</td>
                    <td>{fmtCurrencyLocalized(payoutPerCreator, country)}</td>
                    <td>{fmtDate(i.appliedAt)}</td>
                    <td>
                      <StatusBadge status={i.displayStatus} />
                    </td>
                    <td>
                      <Link href={viewHrefFor(i)} className="card-link">
                        View
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="deliv-kanban">
          {KANBAN_COLUMNS.map(({ key, label, tone }) => {
            const colItems = filtered.filter((i) => i.displayStatus === key);
            return (
              <div className={`deliv-kanban-col ${tone}`} key={key}>
                <div className="deliv-kanban-col-head">
                  <span className="deliv-kanban-col-head-label">
                    <span className={`deliv-kanban-col-dot ${tone}`} />
                    {label}
                  </span>
                  <span className="badge badge-neutral">{colItems.length}</span>
                </div>
                {colItems.map((i) => {
                  const c = i.campaign;
                  const payoutPerCreator = c.budget ? Math.round(Number(c.budget) / Math.max(1, c.creator_slots)) : null;
                  return (
                    <Link href={viewHrefFor(i)} className="deliv-kanban-card" key={i.applicationId}>
                      <div className="deliv-kanban-card-media" style={c.cover_url ? { backgroundImage: `url('${c.cover_url}')` } : undefined}>
                        {!c.cover_url && <span className="deliv-kanban-card-media-fallback">{initialsOf(i.brandName)}</span>}
                      </div>
                      <div className="deliv-kanban-card-body">
                        <b>{i.brandName}</b>
                        <span className="deliv-campaign">{c.title}</span>
                        <div className="deliv-kanban-card-meta-row">
                          <Icon name="wallet" size={11} />
                          <span>{fmtCurrencyLocalized(payoutPerCreator, country)} / creator</span>
                        </div>
                        <div className="deliv-kanban-card-meta-row">
                          <Icon name="calendar" size={11} />
                          <span>Applied {fmtDate(i.appliedAt)}</span>
                        </div>
                        <span className="btn btn-secondary btn-sm deliv-kanban-card-btn">
                          View <Icon name="chevronRight" size={12} />
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
