"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { registerForEvent, unregisterFromEvent } from "@/lib/actions/events";
import type { PlatformEvent } from "@/lib/events-data";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DeadlineCountdown } from "@/components/campaigns/DeadlineCountdown";


export function fmtEventDate(startAt: string, endAt: string | null) {
  const start = new Date(startAt);
  const dateStr = start.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  const startTime = start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (!endAt) return `${dateStr} · ${startTime}`;
  const end = new Date(endAt);
  const endTime = end.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${dateStr} · ${startTime} - ${endTime}`;
}

export function RegisterButton({ eventId, registered, size = "" }: { eventId: string; registered: boolean; size?: string }) {
  const [pending, startTransition] = useTransition();
  const [isRegistered, setIsRegistered] = useState(registered);
  const [error, setError] = useState<string | null>(null);

  function toggle() {
    setError(null);
    startTransition(async () => {
      const action = isRegistered ? unregisterFromEvent : registerForEvent;
      const result = await action(eventId);
      if (result?.error) setError(result.error);
      else setIsRegistered((v) => !v);
    });
  }

  return (
    <div style={{ position: "relative" }}>
      <button type="button" className={`btn ${isRegistered ? "btn-secondary" : "btn-gold"} ${size}`} disabled={pending} onClick={toggle}>
        <Icon name={isRegistered ? "check" : "calendar"} size={14} /> {isRegistered ? "Registered" : "Join Event"}
      </button>
      {error && <div className="unlock-error">{error}</div>}
    </div>
  );
}

type Tab = "upcoming" | "registered" | "past";
const SORT_OPTIONS = [
  { value: "soonest", label: "Soonest first" },
  { value: "latest", label: "Latest first" },
];

function dayMonth(iso: string) {
  const d = new Date(iso);
  return { day: d.getDate(), mon: d.toLocaleDateString("en-US", { month: "short" }).toUpperCase() };
}
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const whereOf = (e: PlatformEvent) => (e.is_virtual ? "Virtual" : e.location || "Location TBA");

function EventCard({ e, registered, basePath, past }: { e: PlatformEvent; registered: boolean; basePath: string; past: boolean }) {
  const dm = dayMonth(e.start_at);
  return (
    <article className={`fx-card${registered && !past ? " highlight" : ""}`}>
      <Link href={`${basePath}/${e.id}`} className={`fx-cover${e.cover_url ? "" : " empty"}`} style={e.cover_url ? { backgroundImage: `url('${e.cover_url}')` } : undefined}>
        <span className="fx-cover-top">
          <span className="fx-chip">{e.category}</span>
          <span className="ev-date">
            <b>{dm.day}</b>
            <small>{dm.mon}</small>
          </span>
        </span>
        <span className="fx-cover-bottom">
          <span className="fx-chip">
            <Icon name={e.is_virtual ? "globe" : "building"} size={11} /> {e.is_virtual ? "Virtual" : "In person"}
          </span>
        </span>
      </Link>
      <div className="fx-body">
        <h3 className="fx-title">
          <Link href={`${basePath}/${e.id}`}>{e.title}</Link>
        </h3>
        <div className="ev-meta">
          <span>
            <Icon name="clock" size={12} /> {timeOf(e.start_at)}
            {e.end_at ? ` – ${timeOf(e.end_at)}` : ""}
          </span>
          <span>
            <Icon name="discovery" size={12} /> {whereOf(e)}
          </span>
          {e.host_name && (
            <span>
              <Icon name="creators" size={12} /> {e.host_name}
            </span>
          )}
        </div>
        {!past && (
          <div className="fx-money">
            <div>
              <small>Starts in</small>
              <b>
                <DeadlineCountdown to={e.start_at} compact label="" endedLabel="Live now" />
              </b>
            </div>
            <div>
              <small>Your spot</small>
              <b className={registered ? "gold" : ""}>{registered ? "Registered" : "Open"}</b>
            </div>
          </div>
        )}
        <div className="fx-actions">
          {!past && <RegisterButton eventId={e.id} registered={registered} size="btn-sm" />}
          <Link href={`${basePath}/${e.id}`} className="btn btn-secondary btn-sm">
            Details
          </Link>
        </div>
      </div>
    </article>
  );
}

function EventRow({ e, registered, basePath, past }: { e: PlatformEvent; registered: boolean; basePath: string; past: boolean }) {
  const dm = dayMonth(e.start_at);
  return (
    <article className="fx-row">
      <Link href={`${basePath}/${e.id}`} className="fx-thumb ev-thumb">
        <b>{dm.day}</b>
        <small>{dm.mon}</small>
      </Link>
      <div className="fx-row-main">
        <div className="fx-row-top">
          <span className={`fx-status ${registered ? "done" : past ? "muted" : "open"}`}>{registered ? "Registered" : past ? "Ended" : "Open"}</span>
          <span className="fx-row-brand">{e.category}</span>
          <span className="fx-row-cat">{whereOf(e)}</span>
        </div>
        <Link href={`${basePath}/${e.id}`} className="fx-row-title">
          {e.title}
        </Link>
        <span className="fx-type">
          {timeOf(e.start_at)}
          {e.end_at ? ` – ${timeOf(e.end_at)}` : ""}
          {e.host_name ? ` · ${e.host_name}` : ""}
        </span>
      </div>
      <div className="fx-row-stat">
        <small>Starts in</small>
        <b>{past ? "Ended" : <DeadlineCountdown to={e.start_at} compact label="" endedLabel="Live now" />}</b>
      </div>
      <div className="fx-row-stat" />
      <div className="fx-row-stat" />
      <div className="fx-actions">
        {!past && <RegisterButton eventId={e.id} registered={registered} size="btn-sm" />}
        <Link href={`${basePath}/${e.id}`} className="btn btn-secondary btn-sm">
          Details
        </Link>
      </div>
    </article>
  );
}

export function EventsBoard({ events, registeredIds, basePath }: { events: PlatformEvent[]; registeredIds: Set<string>; basePath: string }) {
  const [tab, setTab] = useState<Tab>("upcoming");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [mode, setMode] = useState<"" | "virtual" | "inperson">("");
  const [sort, setSort] = useState("soonest");
  const [view, setView] = useState<"grid" | "list">("grid");
  // Captured once so "past vs upcoming" is stable for this render.
  const [now] = useState(() => Date.now());

  const isPast = (e: PlatformEvent) => new Date(e.end_at ?? e.start_at).getTime() < now;
  const categories = Array.from(new Set(events.map((e) => e.category))).sort();
  const query = q.trim().toLowerCase();
  const base = events.filter((e) => {
    if (category && e.category !== category) return false;
    if (mode === "virtual" && !e.is_virtual) return false;
    if (mode === "inperson" && e.is_virtual) return false;
    if (query && !`${e.title} ${e.host_name ?? ""} ${e.location ?? ""} ${e.category}`.toLowerCase().includes(query)) return false;
    return true;
  });
  const inTab = (e: PlatformEvent, t: Tab) => (t === "past" ? isPast(e) : t === "registered" ? registeredIds.has(e.id) && !isPast(e) : !isPast(e));
  const list = base
    .filter((e) => inTab(e, tab))
    .sort((a, b) => (sort === "latest" ? (a.start_at < b.start_at ? 1 : -1) : a.start_at < b.start_at ? -1 : 1));
  const tabs: { key: Tab; label: string }[] = [
    { key: "upcoming", label: "Upcoming" },
    { key: "registered", label: "Registered" },
    { key: "past", label: "Past" },
  ];

  return (
    <div className="fx">
      <div className="fx-bar">
        <div className="fx-bar-row">
          <label className="fx-search">
            <Icon name="search" size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search events, hosts or cities…" aria-label="Search events" />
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
          <div className="fx-view" role="group" aria-label="View">
            <button type="button" className={view === "grid" ? "active" : ""} onClick={() => setView("grid")} aria-label="Grid view">
              <Icon name="grid" size={15} />
            </button>
            <button type="button" className={view === "list" ? "active" : ""} onClick={() => setView("list")} aria-label="List view">
              <Icon name="list" size={15} />
            </button>
          </div>
        </div>
        <div className="fx-bar-row wrap">
          <div className="fx-tabs" role="tablist">
            {tabs.map((t) => (
              <button type="button" role="tab" aria-selected={tab === t.key} key={t.key} className={tab === t.key ? "active" : ""} onClick={() => setTab(t.key)}>
                {t.label} <span>{base.filter((e) => inTab(e, t.key)).length}</span>
              </button>
            ))}
          </div>
          <div className="fx-seg" role="group" aria-label="Format">
            {(
              [
                ["", "Any format"],
                ["virtual", "Virtual"],
                ["inperson", "In person"],
              ] as const
            ).map(([k, label]) => (
              <button type="button" key={k} className={mode === k ? "active" : ""} onClick={() => setMode(k)}>
                {label}
              </button>
            ))}
          </div>
          {categories.length > 1 && (
            <div className="fx-niche">
              <CustomSelect
                ariaLabel="Category"
                value={category}
                onChange={setCategory}
                options={[{ label: "All categories", value: "" }, ...categories.map((c) => ({ label: c, value: c }))]}
              />
            </div>
          )}
        </div>
      </div>

      {list.length === 0 ? (
        <div className="fx-empty">
          <span className="fx-empty-ic">
            <Icon name="calendar" size={24} />
          </span>
          <b>{query || category || mode ? "No matches" : tab === "registered" ? "You haven't registered for anything yet" : tab === "past" ? "No past events" : "No upcoming events"}</b>
          <p>Events, masterclasses and meetups are published by the BrandGills team.</p>
        </div>
      ) : view === "grid" ? (
        <div className="fx-grid">
          {list.map((e) => (
            <EventCard e={e} registered={registeredIds.has(e.id)} basePath={basePath} past={isPast(e)} key={e.id} />
          ))}
        </div>
      ) : (
        <div className="fx-list">
          {list.map((e) => (
            <EventRow e={e} registered={registeredIds.has(e.id)} basePath={basePath} past={isPast(e)} key={e.id} />
          ))}
        </div>
      )}
    </div>
  );
}
