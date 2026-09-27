"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Icon } from "@/components/icons/Icon";
import { StageBadge } from "./StageBadge";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useGlobalSearch } from "@/components/shell/SearchContext";
import { initialsOf, fmtDate } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import type { CollabStage } from "@brandgills/shared";

export interface CollaborationRow {
  id: string;
  otherPartyName: string;
  otherPartyAvatarUrl: string | null;
  campaignTitle: string | null;
  coverUrl: string | null;
  platform: string | null;
  amount: number | null;
  stage: CollabStage;
  deadline: string | null;
}

type ViewMode = "table" | "grid" | "kanban";
type TabKey = "all" | "invitation" | "negotiation" | "agreement" | "active" | "payment" | "completed" | "declined";

const STAGE_GROUP: Record<CollabStage, Exclude<TabKey, "all">> = {
  invitation: "invitation",
  application: "negotiation",
  negotiation: "negotiation",
  agreement: "agreement",
  scheduling: "agreement",
  escrow_funded: "active",
  content_creation: "active",
  content_submission: "active",
  review: "active",
  revision: "active",
  approval: "payment",
  payment: "payment",
  completion: "completed",
  rating: "completed",
  declined: "declined",
  cancelled: "declined",
};

const TABS: { key: TabKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "invitation", label: "Invitation" },
  { key: "negotiation", label: "Negotiation" },
  { key: "agreement", label: "Agreement" },
  { key: "active", label: "Active" },
  { key: "payment", label: "Payment" },
  { key: "completed", label: "Completed" },
  { key: "declined", label: "Declined" },
];

const KANBAN_COLUMNS: { key: Exclude<TabKey, "all">; label: string; tone: string }[] = [
  { key: "invitation", label: "Invitation", tone: "tone-info" },
  { key: "negotiation", label: "Negotiation", tone: "tone-warning" },
  { key: "agreement", label: "Agreement", tone: "tone-gold" },
  { key: "active", label: "Active", tone: "tone-warning" },
  { key: "payment", label: "Payment", tone: "tone-gold" },
  { key: "completed", label: "Completed", tone: "tone-success" },
  { key: "declined", label: "Declined", tone: "tone-danger" },
];

const SORT_OPTIONS = [
  { label: "Newest First", value: "newest" },
  { label: "Amount: High to Low", value: "amount_high" },
  { label: "Deadline: Soonest", value: "deadline_soon" },
];

export function CollaborationBoard({ rows, basePath, country }: { rows: CollaborationRow[]; basePath: string; country: string | null }) {
  const { query: search, setQuery: setSearch } = useGlobalSearch();
  const [tab, setTab] = useState<TabKey>("all");
  const [view, setView] = useState<ViewMode>("table");
  const [platform, setPlatform] = useState("");
  const [sort, setSort] = useState("newest");

  const platformOptions = useMemo(() => Array.from(new Set(rows.map((r) => r.platform).filter((p): p is string => !!p))).sort(), [rows]);

  const filtered = useMemo(() => {
    const filteredRows = rows.filter((r) => {
      if (tab !== "all" && STAGE_GROUP[r.stage] !== tab) return false;
      if (platform && r.platform !== platform) return false;
      if (search) {
        const haystack = `${r.otherPartyName} ${r.campaignTitle ?? ""}`.toLowerCase();
        if (!haystack.includes(search.toLowerCase())) return false;
      }
      return true;
    });
    return [...filteredRows].sort((a, b) => {
      if (sort === "amount_high") return Number(b.amount ?? 0) - Number(a.amount ?? 0);
      if (sort === "deadline_soon") {
        const ad = a.deadline ? new Date(a.deadline).getTime() : Infinity;
        const bd = b.deadline ? new Date(b.deadline).getTime() : Infinity;
        return ad - bd;
      }
      return 0;
    });
  }, [rows, search, tab, platform, sort]);

  return (
    <div>
      <div className="fx-bar fx-inline mb-16">
        <div className="fx-bar-row">
          <label className="fx-search">
            <Icon name="search" size={16} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by creator, brand or collaboration…" aria-label="Search collaborations" />
            {search && (
              <button type="button" onClick={() => setSearch("")} aria-label="Clear search">
                <Icon name="close" size={12} />
              </button>
            )}
          </label>
          <div className="fx-sort">
            <Icon name="social" size={13} />
            <CustomSelect
              ariaLabel="Platform"
              value={platform}
              onChange={setPlatform}
              options={[{ label: "All Platforms", value: "" }, ...platformOptions.map((p) => ({ label: p, value: p }))]}
            />
          </div>
          <div className="fx-sort">
            <Icon name="filter" size={13} />
            <CustomSelect ariaLabel="Sort" value={sort} onChange={setSort} options={SORT_OPTIONS} />
          </div>
          <div className="fx-view" role="group" aria-label="View">
            <button type="button" className={view === "table" ? "active" : ""} onClick={() => setView("table")} aria-label="Table view" title="Table">
              <Icon name="list" size={15} />
            </button>
            <button type="button" className={view === "grid" ? "active" : ""} onClick={() => setView("grid")} aria-label="Grid view" title="Grid">
              <Icon name="grid" size={15} />
            </button>
            <button type="button" className={view === "kanban" ? "active" : ""} onClick={() => setView("kanban")} aria-label="Kanban view" title="Kanban">
              <Icon name="dashboard" size={15} />
            </button>
          </div>
        </div>
        <div className="fx-bar-row wrap">
          <div className="fx-tabs" role="tablist">
            {TABS.map((t) => (
              <button type="button" role="tab" aria-selected={tab === t.key} key={t.key} className={tab === t.key ? "active" : ""} onClick={() => setTab(t.key)}>
                {t.label} <span>{t.key === "all" ? rows.length : rows.filter((r) => STAGE_GROUP[r.stage] === t.key).length}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <div className="es-icon">
            <Icon name="collab" size={26} />
          </div>
          <h3>No collaborations here</h3>
          <p>Try a different tab, or clear your search.</p>
        </div>
      ) : view === "table" ? (
        <div className="table-wrap">
          <table className="dtable">
            <thead>
              <tr>
                <th>Collaboration</th>
                <th>Platform</th>
                <th>Amount</th>
                <th>Stage</th>
                <th>Deadline</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div className="flex items-center gap-10">
                      <div className="avatar sz-36">
                        {r.otherPartyAvatarUrl ? <Image src={r.otherPartyAvatarUrl} alt={r.otherPartyName} fill sizes="36px" /> : initialsOf(r.otherPartyName)}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div className="fw-600">{r.otherPartyName}</div>
                        {r.campaignTitle && <div className="text-xs text-muted">{r.campaignTitle}</div>}
                      </div>
                    </div>
                  </td>
                  <td>{r.platform ? <PlatformBadge name={r.platform} /> : <span className="text-muted">—</span>}</td>
                  <td className="fw-600">{fmtCurrencyLocalized(r.amount ?? 0, country)}</td>
                  <td>
                    <StageBadge stage={r.stage} />
                  </td>
                  <td>{r.deadline ? fmtDate(r.deadline) : "—"}</td>
                  <td>
                    <Link href={`${basePath}/${r.id}`} className="btn btn-secondary btn-sm">
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : view === "grid" ? (
        <div className="card-grid-auto">
          {filtered.map((r) => (
            <div className="camp-card" key={r.id}>
              <div className="camp-card-media" style={r.coverUrl ? { backgroundImage: `url('${r.coverUrl}')` } : undefined}>
                {!r.coverUrl && (
                  <span className="camp-media-fallback">
                    <span className="camp-media-fallback-badge">{initialsOf(r.otherPartyName)}</span>
                  </span>
                )}
                <div className="camp-media-top">
                  {r.platform && <span className="camp-media-tag">{r.platform}</span>}
                  <StageBadge stage={r.stage} />
                </div>
              </div>
              <div className="camp-card-body">
                <div className="camp-brand-name">{r.otherPartyName}</div>
                <div className="camp-title">{r.campaignTitle || "Direct Collaboration"}</div>
                <div className="camp-quickrow">
                  <div>
                    <span>Amount</span>
                    <b>{fmtCurrencyLocalized(r.amount ?? 0, country)}</b>
                  </div>
                  <div>
                    <span>Deadline</span>
                    <b>{r.deadline ? fmtDate(r.deadline) : "TBD"}</b>
                  </div>
                </div>
                <div className="camp-card-footer">
                  <span className="text-muted text-xs">{r.platform || "No platform set"}</span>
                  <Link href={`${basePath}/${r.id}`} className="btn btn-secondary btn-sm">
                    Open <Icon name="chevronRight" size={12} />
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="deliv-kanban">
          {KANBAN_COLUMNS.map(({ key, label, tone }) => {
            const colItems = filtered.filter((r) => STAGE_GROUP[r.stage] === key);
            return (
              <div className={`deliv-kanban-col ${tone}`} key={key}>
                <div className="deliv-kanban-col-head">
                  <span className="deliv-kanban-col-head-label">
                    <span className={`deliv-kanban-col-dot ${tone}`} />
                    {label}
                  </span>
                  <span className="badge badge-neutral">{colItems.length}</span>
                </div>
                {colItems.map((r) => (
                  <Link href={`${basePath}/${r.id}`} className="deliv-kanban-card" key={r.id}>
                    <div className="deliv-kanban-card-media" style={r.coverUrl ? { backgroundImage: `url('${r.coverUrl}')` } : undefined}>
                      {!r.coverUrl && <span className="deliv-kanban-card-media-fallback">{initialsOf(r.otherPartyName)}</span>}
                    </div>
                    <div className="deliv-kanban-card-body">
                      <b>{r.otherPartyName}</b>
                      <span className="deliv-campaign">{r.campaignTitle || "Direct Collaboration"}</span>
                      <div className="deliv-kanban-card-meta-row">
                        <Icon name="wallet" size={11} />
                        <span>{fmtCurrencyLocalized(r.amount ?? 0, country)}</span>
                      </div>
                      <div className="deliv-kanban-card-meta-row">
                        <Icon name="calendar" size={11} />
                        <span>{r.deadline ? fmtDate(r.deadline) : "No deadline"}</span>
                      </div>
                      <span className="btn btn-secondary btn-sm deliv-kanban-card-btn">
                        Open <Icon name="chevronRight" size={12} />
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
