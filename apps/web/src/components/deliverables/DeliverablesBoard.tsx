"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Icon } from "@/components/icons/Icon";
import { StageBadge } from "@/components/collaboration/StageBadge";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DeadlineCountdown } from "@/components/campaigns/DeadlineCountdown";
import { initialsOf, fmtDate } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { COLLAB_STAGE_LABEL } from "@brandgills/shared";
import type { DeliverableGroup } from "@/lib/deliverables-data";

// Deliverables (Creator + Brand): the same discover bar and cards as
// Find / My Collaborations, plus Table, Kanban and Calendar views.

type ViewMode = "grid" | "table" | "kanban" | "calendar";
type FilterMode = "all" | "action" | "pending" | "completed";

const COMPLETED_STAGES = new Set(["completion", "rating"]);
const KANBAN_TO_START = new Set(["invitation", "agreement", "declined", "cancelled"]);
const KANBAN_IN_PROGRESS = new Set(["scheduling", "escrow_funded", "content_creation", "content_submission", "review", "revision"]);
const CREATOR_CAN_SUBMIT = new Set(["escrow_funded", "content_creation", "content_submission", "revision"]);
const CLOSED = new Set(["approval", "payment", "completion", "rating", "declined", "cancelled"]);

const SORT_OPTIONS = [
  { label: "Due soonest", value: "due" },
  { label: "Needs action first", value: "action" },
  { label: "Highest payout", value: "payout" },
  { label: "Least progress", value: "progress" },
];
const VIEWS: { key: ViewMode; icon: "grid" | "list" | "dashboard" | "calendar"; label: string }[] = [
  { key: "grid", icon: "grid", label: "Grid" },
  { key: "table", icon: "list", label: "Table" },
  { key: "kanban", icon: "dashboard", label: "Kanban" },
  { key: "calendar", icon: "calendar", label: "Calendar" },
];

function stageTone(stage: string): string {
  if (COMPLETED_STAGES.has(stage) || stage === "payment") return "done";
  if (stage === "declined" || stage === "cancelled") return "muted";
  if (stage === "revision") return "active";
  if (stage === "review" || stage === "content_submission") return "info";
  return "open";
}

function Due({ g }: { g: DeliverableGroup }) {
  if (!g.deadline) return <b>No deadline</b>;
  if (CLOSED.has(g.stage)) return <b>{fmtDate(g.deadline)}</b>;
  return (
    <b title={fmtDate(g.deadline)}>
      <DeadlineCountdown to={g.deadline} compact label="left" endedLabel="Past due" />
    </b>
  );
}

function Progress({ done, total }: { done: number; total: number }) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div className="dv-progress">
      <div className="dv-progress-top">
        <span>
          <b>{done}</b> of {total} delivered
        </span>
        <span>{pct}%</span>
      </div>
      <div className="dv-bar">
        <i style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function PrimaryAction({ g, basePath, viewerRole, needsAction }: { g: DeliverableGroup; basePath: string; viewerRole: "creator" | "brand"; needsAction: number }) {
  if (viewerRole === "creator" && CREATOR_CAN_SUBMIT.has(g.stage)) {
    return (
      <Link href={`${basePath}/${g.collaborationId}/submit`} className="btn btn-gold btn-sm">
        <Icon name="upload" size={13} /> {needsAction > 0 ? "Revise" : "Submit"}
      </Link>
    );
  }
  if (viewerRole === "brand" && needsAction > 0) {
    return (
      <Link href={`${basePath}/${g.collaborationId}/review`} className="btn btn-gold btn-sm">
        <Icon name="eye" size={13} /> Review
      </Link>
    );
  }
  return null;
}

function Card({
  g,
  country,
  basePath,
  viewerRole,
  needsAction,
  actionLabel,
}: {
  g: DeliverableGroup;
  country: string | null;
  basePath: string;
  viewerRole: "creator" | "brand";
  needsAction: number;
  actionLabel: string;
}) {
  return (
    <article className={`fx-card${needsAction > 0 ? " highlight" : ""}`}>
      <Link href={`${basePath}/${g.collaborationId}`} className={`fx-cover dv-cover${g.coverUrl ? "" : " empty"}`} style={g.coverUrl ? { backgroundImage: `url('${g.coverUrl}')` } : undefined}>
        <span className="fx-cover-top">
          {g.otherPartyCategory && <span className="fx-chip">{g.otherPartyCategory}</span>}
          {needsAction > 0 && (
            <span className="dv-alert">
              <Icon name="warning" size={11} /> {needsAction} {actionLabel}
            </span>
          )}
        </span>
        <span className="fx-cover-bottom">
          <span className="fx-brand">
            <span className="fx-brand-av dv-av">
              {g.otherPartyAvatarUrl ? <Image src={g.otherPartyAvatarUrl} alt="" fill sizes="28px" /> : initialsOf(g.otherPartyName)}
            </span>
            <span>{g.otherPartyName}</span>
          </span>
        </span>
      </Link>
      <div className="fx-body">
        <h3 className="fx-title">
          <Link href={`${basePath}/${g.collaborationId}`}>{g.campaignTitle}</Link>
        </h3>
        <div className="fx-meta">
          <span className={`fx-status ${stageTone(g.stage)}`}>{COLLAB_STAGE_LABEL[g.stage] ?? g.stage}</span>
          <span className="dv-contract">{g.contractId}</span>
        </div>
        <Progress done={g.totalDone} total={g.totalRequired} />
        {g.requiredServices.length > 0 && (
          <div className="dv-services">
            {g.requiredServices.map((s, i) => (
              <span className={i < g.totalDone ? "done" : ""} key={s + i}>
                <Icon name={i < g.totalDone ? "check" : "clock"} size={10} /> {s}
              </span>
            ))}
          </div>
        )}
        <div className="fx-money">
          <div>
            <small>Payout</small>
            <b className="gold">{fmtCurrencyLocalized(g.payout, country)}</b>
          </div>
          <div>
            <small>Due</small>
            <Due g={g} />
          </div>
        </div>
        <div className="fx-actions">
          <PrimaryAction g={g} basePath={basePath} viewerRole={viewerRole} needsAction={needsAction} />
          <Link href={`${basePath}/${g.collaborationId}`} className="btn btn-secondary btn-sm">
            Details
          </Link>
        </div>
      </div>
    </article>
  );
}

export function DeliverablesBoard({
  groups,
  country,
  basePath,
  partyLabel,
  viewerRole,
}: {
  groups: DeliverableGroup[];
  country: string | null;
  basePath: string;
  partyLabel: string;
  viewerRole: "creator" | "brand";
}) {
  const [view, setView] = useState<ViewMode>("grid");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("due");
  const [monthOffset, setMonthOffset] = useState(0);
  // Same statuses the sidebar's "Deliverables" nav badge counts, so the
  // numbers on cards add up to that badge.
  const actionStatuses = viewerRole === "brand" ? new Set(["submitted", "under_review"]) : new Set(["revision_requested"]);
  const actionLabel = viewerRole === "brand" ? "to review" : "to revise";
  const needsActionById = new Map(groups.map((g) => [g.collaborationId, g.deliverables.filter((d) => actionStatuses.has(d.status)).length]));
  const needs = (g: DeliverableGroup) => needsActionById.get(g.collaborationId) ?? 0;

  const query = q.trim().toLowerCase();
  const searched = groups.filter((g) => !query || `${g.otherPartyName} ${g.campaignTitle} ${g.contractId} ${g.otherPartyCategory ?? ""}`.toLowerCase().includes(query));
  const counts = {
    all: searched.length,
    action: searched.filter((g) => needs(g) > 0).length,
    pending: searched.filter((g) => !COMPLETED_STAGES.has(g.stage)).length,
    completed: searched.filter((g) => COMPLETED_STAGES.has(g.stage)).length,
  };
  const filtered = searched
    .filter((g) => {
      if (filter === "action") return needs(g) > 0;
      if (filter === "pending") return !COMPLETED_STAGES.has(g.stage);
      if (filter === "completed") return COMPLETED_STAGES.has(g.stage);
      return true;
    })
    .sort((a, b) => {
      if (sort === "action") return needs(b) - needs(a);
      if (sort === "payout") return b.payout - a.payout;
      if (sort === "progress") return a.totalDone / Math.max(1, a.totalRequired) - b.totalDone / Math.max(1, b.totalRequired);
      return (a.deadline ? new Date(a.deadline).getTime() : Infinity) - (b.deadline ? new Date(b.deadline).getTime() : Infinity);
    });

  const calendar = useMemo(() => {
    const today = new Date();
    const viewDate = new Date(today.getFullYear(), today.getMonth() + monthOffset, 1);
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const startOffset = viewDate.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const itemsByDay = new Map<number, { label: string; id: string }[]>();
    for (const g of groups) {
      if (!g.deadline) continue;
      const d = new Date(g.deadline);
      if (d.getFullYear() === year && d.getMonth() === month) {
        const pendingType = g.deliverables.find((dv) => dv.status !== "approved")?.type;
        const label = `${g.otherPartyName} — ${pendingType ? `${pendingType} due` : "Deadline"}`;
        const arr = itemsByDay.get(d.getDate()) ?? [];
        arr.push({ label, id: g.collaborationId });
        itemsByDay.set(d.getDate(), arr);
      }
    }
    const cells: { day: number | null; items: { label: string; id: string }[] }[] = [];
    for (let i = 0; i < startOffset; i++) cells.push({ day: null, items: [] });
    for (let d = 1; d <= daysInMonth; d++) cells.push({ day: d, items: itemsByDay.get(d) ?? [] });
    while (cells.length % 7 !== 0) cells.push({ day: null, items: [] });
    const isCurrentMonth = year === today.getFullYear() && month === today.getMonth();
    return {
      cells,
      monthLabel: viewDate.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
      todayDate: isCurrentMonth ? today.getDate() : -1,
    };
  }, [groups, monthOffset]);

  const tabs: { key: FilterMode; label: string }[] = [
    { key: "all", label: `All ${partyLabel.toLowerCase()}s` },
    { key: "action", label: viewerRole === "brand" ? "To review" : "To revise" },
    { key: "pending", label: "In progress" },
    { key: "completed", label: "Completed" },
  ];

  return (
    <div className="fx">
      <div className="fx-bar">
        <div className="fx-bar-row">
          <label className="fx-search">
            <Icon name="search" size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${partyLabel.toLowerCase()}s, collaborations or contract no…`} aria-label="Search deliverables" />
            {q && (
              <button type="button" onClick={() => setQ("")} aria-label="Clear search">
                <Icon name="close" size={12} />
              </button>
            )}
          </label>
          {view !== "calendar" && (
            <div className="fx-sort">
              <Icon name="filter" size={13} />
              <CustomSelect ariaLabel="Sort" value={sort} onChange={setSort} options={SORT_OPTIONS} />
            </div>
          )}
          <div className="fx-view" role="group" aria-label="View">
            {VIEWS.map((v) => (
              <button type="button" key={v.key} className={view === v.key ? "active" : ""} onClick={() => setView(v.key)} aria-label={`${v.label} view`} title={v.label}>
                <Icon name={v.icon} size={15} />
              </button>
            ))}
          </div>
        </div>
        <div className="fx-bar-row wrap">
          <div className="fx-tabs" role="tablist">
            {tabs.map((t) => (
              <button type="button" role="tab" aria-selected={filter === t.key} key={t.key} className={filter === t.key ? "active" : ""} onClick={() => setFilter(t.key)}>
                {t.label} <span className={t.key === "action" && counts.action > 0 && filter !== "action" ? "hot" : ""}>{counts[t.key]}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 && view !== "calendar" ? (
        <div className="fx-empty">
          <span className="fx-empty-ic">
            <Icon name="upload" size={24} />
          </span>
          <b>{query ? "No matches" : filter === "action" ? "Nothing waiting on you" : "No deliverables here yet"}</b>
          <p>
            {query
              ? "Try another search."
              : filter === "action"
                ? "You're all caught up."
                : `Once a ${partyLabel.toLowerCase()} starts a collaboration with you, its deliverables will show up here.`}
          </p>
        </div>
      ) : view === "grid" ? (
        <div className="fx-grid">
          {filtered.map((g) => (
            <Card g={g} country={country} basePath={basePath} viewerRole={viewerRole} needsAction={needs(g)} actionLabel={actionLabel} key={g.collaborationId} />
          ))}
        </div>
      ) : view === "table" ? (
        <div className="table-wrap">
          <table className="dtable">
            <thead>
              <tr>
                <th>{partyLabel}</th>
                <th>Collaboration</th>
                <th>Progress</th>
                <th>Payout</th>
                <th>Due</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((g) => (
                <tr key={g.collaborationId}>
                  <td>
                    <div className="flex items-center gap-10">
                      <div className="avatar sz-36 disco-avatar">
                        {g.otherPartyAvatarUrl ? <Image src={g.otherPartyAvatarUrl} alt={g.otherPartyName} fill sizes="36px" /> : initialsOf(g.otherPartyName)}
                      </div>
                      <b>{g.otherPartyName}</b>
                    </div>
                  </td>
                  <td>{g.campaignTitle}</td>
                  <td style={{ minWidth: 150 }}>
                    <Progress done={g.totalDone} total={g.totalRequired} />
                  </td>
                  <td className="cell-primary">{fmtCurrencyLocalized(g.payout, country)}</td>
                  <td>
                    <Due g={g} />
                  </td>
                  <td>
                    <div className="flex items-center gap-6" style={{ flexWrap: "wrap" }}>
                      <StageBadge stage={g.stage} />
                      {needs(g) > 0 && (
                        <span className="badge badge-gold">
                          {needs(g)} {actionLabel}
                        </span>
                      )}
                    </div>
                  </td>
                  <td>
                    <div className="flex gap-6">
                      <PrimaryAction g={g} basePath={basePath} viewerRole={viewerRole} needsAction={needs(g)} />
                      <Link href={`${basePath}/${g.collaborationId}`} className="btn btn-secondary btn-sm">
                        View
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : view === "kanban" ? (
        <div className="deliv-kanban">
          {(
            [
              ["To start", "tone-info", (g: DeliverableGroup) => KANBAN_TO_START.has(g.stage)],
              ["In progress", "tone-warning", (g: DeliverableGroup) => KANBAN_IN_PROGRESS.has(g.stage)],
              ["Completed", "tone-success", (g: DeliverableGroup) => COMPLETED_STAGES.has(g.stage)],
            ] as const
          ).map(([label, tone, match]) => {
            const items = filtered.filter(match);
            return (
              <div className={`deliv-kanban-col ${tone}`} key={label}>
                <div className="deliv-kanban-col-head">
                  <span className="deliv-kanban-col-head-label">
                    <span className={`deliv-kanban-col-dot ${tone}`} />
                    {label}
                  </span>
                  <span className="badge badge-neutral">{items.length}</span>
                </div>
                {items.map((g) => (
                  <Link href={`${basePath}/${g.collaborationId}`} className="deliv-kanban-card" key={g.collaborationId}>
                    <div className="deliv-kanban-card-media" style={g.coverUrl ? { backgroundImage: `url('${g.coverUrl}')` } : undefined}>
                      {!g.coverUrl && <span className="deliv-kanban-card-media-fallback">{initialsOf(g.otherPartyName)}</span>}
                      {needs(g) > 0 && (
                        <span className="deliv-card-action-badge" style={{ top: 6, right: 6 }}>
                          {needs(g)}
                        </span>
                      )}
                    </div>
                    <div className="deliv-kanban-card-body">
                      <b>{g.otherPartyName}</b>
                      <span className="deliv-campaign">{g.campaignTitle}</span>
                      <Progress done={g.totalDone} total={g.totalRequired} />
                      <div className="deliv-kanban-card-meta-row">
                        <Icon name="wallet" size={11} />
                        <span>{fmtCurrencyLocalized(g.payout, country)}</span>
                      </div>
                      <div className="deliv-kanban-card-meta-row">
                        <Icon name="calendar" size={11} />
                        <span>{g.deadline ? fmtDate(g.deadline) : "No deadline"}</span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="deliv-calendar">
          <div className="deliv-calendar-head">
            <span>{calendar.monthLabel}</span>
            <div className="deliv-calendar-nav">
              <button type="button" onClick={() => setMonthOffset((m) => m - 1)} aria-label="Previous month">
                <Icon name="chevronLeft" size={14} />
              </button>
              <button type="button" onClick={() => setMonthOffset(0)} className="deliv-calendar-today">
                Today
              </button>
              <button type="button" onClick={() => setMonthOffset((m) => m + 1)} aria-label="Next month">
                <Icon name="chevronRight" size={14} />
              </button>
            </div>
          </div>
          <div className="deliv-calendar-weekdays">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>
          <div className="deliv-calendar-grid">
            {calendar.cells.map((cell, i) => (
              <div key={i} className={`deliv-calendar-cell${cell.day ? "" : " muted"}${cell.day === calendar.todayDate ? " today" : ""}`}>
                {cell.day && <div className="deliv-calendar-daynum">{cell.day}</div>}
                {cell.items.map((item) => (
                  <Link href={`${basePath}/${item.id}`} className="deliv-calendar-item" key={item.id}>
                    {item.label}
                  </Link>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
