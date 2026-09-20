"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { registerForEvent, unregisterFromEvent } from "@/lib/actions/events";
import type { PlatformEvent } from "@/lib/events-data";

type ViewMode = "grid" | "list" | "kanban";

const CATEGORIES = ["Networking", "Masterclass", "Summit", "VIP Meetup"];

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

function EventListCard({ e, registered, basePath }: { e: PlatformEvent; registered: boolean; basePath: string }) {
  return (
    <div className="event-card">
      <div className="event-card-media" style={e.cover_url ? { backgroundImage: `url('${e.cover_url}')` } : undefined}>
        <span className="badge badge-gold event-card-tag">{e.category}</span>
      </div>
      <div className="event-card-body">
        <div>
          <Link href={`${basePath}/${e.id}`} className="event-card-title event-card-title-link">
            {e.title}
          </Link>
          <div className="event-card-meta">
            <Icon name="calendar" size={13} /> {fmtEventDate(e.start_at, e.end_at)}
          </div>
          <div className="event-card-meta">
            <Icon name="discovery" size={13} /> {e.is_virtual ? "Virtual" : e.location || "Location TBA"}
          </div>
          {e.host_name && (
            <div className="event-card-meta">
              <Icon name="creators" size={13} /> {e.host_name}
            </div>
          )}
        </div>
        <div className="event-card-actions">
          <RegisterButton eventId={e.id} registered={registered} />
          <Link href={`${basePath}/${e.id}`} className="btn btn-secondary">
            <Icon name="eye" size={14} /> Event Details
          </Link>
          {e.info_url && (
            <a href={e.info_url} target="_blank" rel="noreferrer" className="btn btn-secondary">
              <Icon name="external" size={14} /> Info Link
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

function EventGridCard({ e, registered, basePath }: { e: PlatformEvent; registered: boolean; basePath: string }) {
  return (
    <div className="event-grid-card">
      <Link href={`${basePath}/${e.id}`} className="event-grid-media" style={e.cover_url ? { backgroundImage: `url('${e.cover_url}')` } : undefined}>
        <span className="badge badge-gold event-card-tag">{e.category}</span>
      </Link>
      <div className="event-grid-body">
        <Link href={`${basePath}/${e.id}`} className="event-card-title event-card-title-link">
          {e.title}
        </Link>
        <div className="event-card-meta">
          <Icon name="calendar" size={12} /> {fmtEventDate(e.start_at, e.end_at)}
        </div>
        <div className="event-card-meta">
          <Icon name="discovery" size={12} /> {e.is_virtual ? "Virtual" : e.location || "Location TBA"}
        </div>
        <div className="event-grid-actions">
          <RegisterButton eventId={e.id} registered={registered} size="btn-sm" />
          <Link href={`${basePath}/${e.id}`} className="btn btn-secondary btn-sm">
            <Icon name="eye" size={13} /> Details
          </Link>
        </div>
      </div>
    </div>
  );
}

function EventKanbanCard({ e, registered, basePath }: { e: PlatformEvent; registered: boolean; basePath: string }) {
  return (
    <div className="event-kanban-card">
      {e.cover_url && <div className="event-kanban-thumb" style={{ backgroundImage: `url('${e.cover_url}')` }} />}
      <div className="event-kanban-body">
        <Link href={`${basePath}/${e.id}`} className="event-card-title-link">
          <b>{e.title}</b>
        </Link>
        <div className="event-card-meta">
          <Icon name="calendar" size={11} /> {fmtEventDate(e.start_at, e.end_at)}
        </div>
        <div className="event-card-meta">
          <Icon name="discovery" size={11} /> {e.is_virtual ? "Virtual" : e.location || "Location TBA"}
        </div>
        <div className="event-grid-actions">
          <RegisterButton eventId={e.id} registered={registered} size="btn-sm" />
          <Link href={`${basePath}/${e.id}`} className="btn btn-secondary btn-sm">
            <Icon name="eye" size={13} />
          </Link>
        </div>
      </div>
    </div>
  );
}

export function EventsBoard({
  events,
  registeredIds,
  basePath,
}: {
  events: PlatformEvent[];
  registeredIds: Set<string>;
  basePath: string;
}) {
  const [category, setCategory] = useState<string>("All");
  const [view, setView] = useState<ViewMode>("grid");

  const filtered = category === "All" ? events : events.filter((e) => e.category === category);

  return (
    <div className="events-main">
      <div className="events-toolbar">
        <h3>
          Platform Events <span className="badge badge-gold">{events.length} Available</span>
        </h3>
        <div className="view-toggle">
          <button type="button" className={view === "grid" ? "active" : ""} onClick={() => setView("grid")}>
            Grid
          </button>
          <button type="button" className={view === "list" ? "active" : ""} onClick={() => setView("list")}>
            List
          </button>
          <button type="button" className={view === "kanban" ? "active" : ""} onClick={() => setView("kanban")}>
            Kanban
          </button>
        </div>
      </div>
      <div className="deliv-filter-tabs mb-16">
        <button type="button" className={category === "All" ? "active" : ""} onClick={() => setCategory("All")}>
          All
        </button>
        {CATEGORIES.map((c) => (
          <button type="button" key={c} className={category === c ? "active" : ""} onClick={() => setCategory(c)}>
            {c}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <div className="es-icon">
            <Icon name="calendar" size={26} />
          </div>
          <h3>No events in this category</h3>
          <p>Check back soon, or browse another category.</p>
        </div>
      ) : view === "list" ? (
        <div className="event-card-list">
          {filtered.map((e) => (
            <EventListCard e={e} registered={registeredIds.has(e.id)} basePath={basePath} key={e.id} />
          ))}
        </div>
      ) : view === "grid" ? (
        <div className="grid grid-3 gap-16">
          {filtered.map((e) => (
            <EventGridCard e={e} registered={registeredIds.has(e.id)} basePath={basePath} key={e.id} />
          ))}
        </div>
      ) : (
        <div className="event-kanban">
          {CATEGORIES.map((c) => {
            const items = filtered.filter((e) => e.category === c);
            return (
              <div className="deliv-kanban-col" key={c}>
                <div className="deliv-kanban-col-head">
                  <span>{c}</span>
                  <span className="badge badge-neutral">{items.length}</span>
                </div>
                {items.map((e) => (
                  <EventKanbanCard e={e} registered={registeredIds.has(e.id)} basePath={basePath} key={e.id} />
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
