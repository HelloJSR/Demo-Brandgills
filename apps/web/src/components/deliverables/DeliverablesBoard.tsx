"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Icon } from "@/components/icons/Icon";
import { StageBadge } from "@/components/collaboration/StageBadge";
import { initialsOf, fmtDate } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import type { DeliverableGroup } from "@/lib/deliverables-data";

type ViewMode = "grid" | "table" | "kanban" | "calendar";
type FilterMode = "all" | "pending" | "completed";

const COMPLETED_STAGES = new Set(["completion", "rating"]);
const KANBAN_TO_START = new Set(["invitation", "agreement", "declined", "cancelled"]);
const KANBAN_IN_PROGRESS = new Set(["scheduling", "escrow_funded", "content_creation", "content_submission", "review", "revision"]);

function ProgressCell({ done, total }: { done: number; total: number }) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div>
      <div className="deliv-progress-row">
        <span>
          Deliverables Done: {done} of {total}
        </span>
        <span>{pct}%</span>
      </div>
      <div className="progress">
        <div className="progress-bar" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function DeliverableCard({
  g,
  country,
  basePath,
  needsActionCount,
  actionLabel,
}: {
  g: DeliverableGroup;
  country: string | null;
  basePath: string;
  needsActionCount: number;
  actionLabel: string;
}) {
  const completed = COMPLETED_STAGES.has(g.stage);
  return (
    <div className={`deliv-card${needsActionCount > 0 ? " deliv-card-needs-action" : ""}`}>
      {needsActionCount > 0 && (
        <span className="deliv-card-action-badge" title={`${needsActionCount} ${actionLabel}`}>
          {needsActionCount}
        </span>
      )}
      <div className="deliv-card-top">
        <div className="deliv-brand">
          <div className="avatar sz-44 disco-avatar">
            {g.otherPartyAvatarUrl ? <Image src={g.otherPartyAvatarUrl} alt={g.otherPartyName} fill sizes="44px" /> : initialsOf(g.otherPartyName)}
          </div>
          <div className="deliv-brand-meta">
            <span>{g.otherPartyCategory || "—"}</span>
            <b>{g.otherPartyName}</b>
          </div>
        </div>
        <span className={`badge ${completed ? "badge-success" : "badge-warning"}`}>{completed ? "Completed" : "Pending"}</span>
      </div>
      {needsActionCount > 0 && (
        <div className="deliv-card-action-line">
          <Icon name="warning" size={12} /> {needsActionCount} {actionLabel}
        </div>
      )}
      <div>
        <div className="deliv-campaign">{g.campaignTitle}</div>
        <div className="deliv-contract">Contract: {g.contractId}</div>
      </div>
      <ProgressCell done={g.totalDone} total={g.totalRequired} />
      {g.requiredServices.length > 0 && (
        <div>
          <div className="deliv-services-label">Required Services</div>
          <div className="chip-select">
            {g.requiredServices.map((s, i) => (
              <span className={`deliv-service-pill${i < g.totalDone ? " done" : ""}`} key={s + i}>
                <i /> {s}
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="deliv-footer">
        <div>
          <span>Payout &amp; Deadline</span>
          <b>
            {fmtCurrencyLocalized(g.payout, country)} · {g.deadline ? fmtDate(g.deadline) : "No deadline"}
          </b>
        </div>
        <Link href={`${basePath}/${g.collaborationId}`} className="card-link">
          View Details <Icon name="chevronRight" size={12} />
        </Link>
      </div>
    </div>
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
  // Same statuses the sidebar's "Deliverables" nav badge counts — so a
  // card's own number always adds up to that total, telling you exactly
  // which card the badge is about instead of just a bare unscoped count.
  const actionStatuses = viewerRole === "brand" ? new Set(["submitted", "under_review"]) : new Set(["revision_requested"]);
  const actionLabel = viewerRole === "brand" ? "to review" : "to revise";
  const needsActionCountByGroup = new Map(groups.map((g) => [g.collaborationId, g.deliverables.filter((d) => actionStatuses.has(d.status)).length]));
  const [monthOffset, setMonthOffset] = useState(0);

  const filtered = groups.filter((g) => {
    if (filter === "pending") return !COMPLETED_STAGES.has(g.stage);
    if (filter === "completed") return COMPLETED_STAGES.has(g.stage);
    return true;
  });

  const pendingCount = groups.filter((g) => !COMPLETED_STAGES.has(g.stage)).length;
  const completedCount = groups.filter((g) => COMPLETED_STAGES.has(g.stage)).length;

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

  return (
    <div>
      <div className="deliv-toolbar">
        <div className="deliv-filter-tabs">
          <button type="button" className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>
            All {partyLabel}s ({groups.length})
          </button>
          <button type="button" className={filter === "pending" ? "active" : ""} onClick={() => setFilter("pending")}>
            Pending / In Progress ({pendingCount})
          </button>
          <button type="button" className={filter === "completed" ? "active" : ""} onClick={() => setFilter("completed")}>
            Completed ({completedCount})
          </button>
        </div>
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
          <button type="button" className={view === "calendar" ? "active" : ""} onClick={() => setView("calendar")}>
            Calendar
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <div className="es-icon">
            <Icon name="upload" size={26} />
          </div>
          <h3>No deliverables here yet</h3>
          <p>Once a {partyLabel.toLowerCase()} starts a collaboration with you, its deliverables will show up here.</p>
        </div>
      ) : view === "grid" ? (
        <div className="grid grid-3 gap-16">
          {filtered.map((g) => (
            <DeliverableCard
              g={g}
              country={country}
              basePath={basePath}
              needsActionCount={needsActionCountByGroup.get(g.collaborationId) ?? 0}
              actionLabel={actionLabel}
              key={g.collaborationId}
            />
          ))}
        </div>
      ) : view === "table" ? (
        <div className="table-wrap">
          <table className="dtable">
            <thead>
              <tr>
                <th>{partyLabel}</th>
                <th>Campaign</th>
                <th>Progress</th>
                <th>Payout</th>
                <th>Deadline</th>
                <th>Status</th>
                <th>Action</th>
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
                  <td>
                    {g.totalDone} of {g.totalRequired}
                  </td>
                  <td>{fmtCurrencyLocalized(g.payout, country)}</td>
                  <td>{g.deadline ? fmtDate(g.deadline) : "—"}</td>
                  <td>
                    <div className="flex items-center gap-6">
                      <StageBadge stage={g.stage} />
                      {(needsActionCountByGroup.get(g.collaborationId) ?? 0) > 0 && (
                        <span className="badge badge-gold">
                          {needsActionCountByGroup.get(g.collaborationId)} {actionLabel}
                        </span>
                      )}
                    </div>
                  </td>
                  <td>
                    <Link href={`${basePath}/${g.collaborationId}`} className="card-link">
                      View
                    </Link>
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
              ["To Start", "tone-info", (g: DeliverableGroup) => KANBAN_TO_START.has(g.stage)],
              ["In Progress", "tone-warning", (g: DeliverableGroup) => KANBAN_IN_PROGRESS.has(g.stage)],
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
                      {(needsActionCountByGroup.get(g.collaborationId) ?? 0) > 0 && (
                        <span className="deliv-card-action-badge" style={{ top: 6, right: 6 }}>
                          {needsActionCountByGroup.get(g.collaborationId)}
                        </span>
                      )}
                    </div>
                    <div className="deliv-kanban-card-body">
                      <b>{g.otherPartyName}</b>
                      <span className="deliv-campaign">{g.campaignTitle}</span>
                      <div className="deliv-kanban-card-meta-row">
                        <Icon name="wallet" size={11} />
                        <span>{fmtCurrencyLocalized(g.payout, country)}</span>
                      </div>
                      <div className="deliv-kanban-card-meta-row">
                        <Icon name="calendar" size={11} />
                        <span>{g.deadline ? fmtDate(g.deadline) : "No deadline"}</span>
                      </div>
                      <span className="btn btn-secondary btn-sm deliv-kanban-card-btn">
                        View Details <Icon name="chevronRight" size={12} />
                      </span>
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
                  <div className="deliv-calendar-item" key={item.id}>
                    {item.label}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
