"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons/Icon";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DeadlineCountdown } from "@/components/campaigns/DeadlineCountdown";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate, initialsOf } from "@/lib/format";
import type { MyCollabGroup, MyCollabItem } from "@/lib/my-collaborations-data";

// Creator → My Collaborations: invites, applications, active deals,
// completed and declined — same discover bar and cards as Find Collaborations.

const TABS: { key: MyCollabGroup; label: string; icon: IconName; empty: string }[] = [
  { key: "invites", label: "Invites", icon: "mail", empty: "No brand invites right now — keep your media kit fresh so brands find you." },
  { key: "applied", label: "Applied", icon: "send", empty: "You haven't applied to anything that's still waiting on a brand." },
  { key: "active", label: "Active", icon: "collab", empty: "No collaborations in progress." },
  { key: "completed", label: "Completed", icon: "checkCircle", empty: "Completed collaborations will show up here." },
  { key: "declined", label: "Declined", icon: "close", empty: "Nothing declined or cancelled." },
];

const TONE: Record<MyCollabGroup, string> = { invites: "open", applied: "info", active: "active", completed: "done", declined: "muted" };

const SORT_OPTIONS = [
  { label: "Latest first", value: "latest" },
  { label: "Due soonest", value: "due" },
  { label: "Highest value", value: "value" },
];

function Due({ item }: { item: MyCollabItem }) {
  if (!item.deadline) return <b>—</b>;
  if (item.group === "completed" || item.group === "declined") return <b>{fmtDate(item.deadline)}</b>;
  return (
    <b title={fmtDate(item.deadline)}>
      <DeadlineCountdown to={item.deadline} compact label="left" endedLabel="Past due" />
    </b>
  );
}

function Avatar({ item, className }: { item: MyCollabItem; className: string }) {
  return (
    <span className={className} style={item.brandAvatarUrl ? { backgroundImage: `url('${item.brandAvatarUrl}')`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}>
      {!item.brandAvatarUrl && initialsOf(item.brandName)}
    </span>
  );
}

function Card({ item, country }: { item: MyCollabItem; country: string | null }) {
  const dueLabel = item.group === "applied" ? "Closes" : "Due";
  return (
    <article className={`fx-card${item.group === "invites" ? " highlight" : ""}`}>
      <Link href={item.href} className={`fx-cover${item.coverUrl ? "" : " empty"}`} style={item.coverUrl ? { backgroundImage: `url('${item.coverUrl}')` } : undefined}>
        <span className="fx-cover-top">{item.category && <span className="fx-chip">{item.category}</span>}</span>
        <span className="fx-cover-bottom">
          <span className="fx-brand">
            <Avatar item={item} className="fx-brand-av" />
            <span>{item.brandName}</span>
          </span>
          {item.platform && (
            <span className="fx-chip" title={item.platform}>
              <PlatformBadge name={item.platform} iconOnly />
            </span>
          )}
        </span>
      </Link>
      <div className="fx-body">
        <h3 className="fx-title">
          <Link href={item.href}>{item.title}</Link>
        </h3>
        <div className="fx-meta">
          <span className={`fx-status ${TONE[item.group]}`}>{item.statusLabel}</span>
          <span>
            {item.group === "applied" ? "Applied" : "Started"} {fmtDate(item.date)}
          </span>
        </div>
        <div className="fx-money">
          <div>
            <small>{item.amountLabel}</small>
            <b className="gold">{item.amount ? fmtCurrencyLocalized(item.amount, country) : "—"}</b>
          </div>
          <div>
            <small>{dueLabel}</small>
            <Due item={item} />
            <span>{item.deadline && item.group !== "completed" && item.group !== "declined" ? fmtDate(item.deadline) : " "}</span>
          </div>
        </div>
        <div className="fx-actions">
          <Link href={item.href} className={`btn btn-sm ${item.group === "invites" || item.group === "active" ? "btn-gold" : "btn-secondary"}`}>
            {item.cta} <Icon name="chevronRight" size={12} />
          </Link>
        </div>
      </div>
    </article>
  );
}

function Row({ item, country }: { item: MyCollabItem; country: string | null }) {
  return (
    <article className="fx-row">
      <Link href={item.href} className={`fx-thumb${item.coverUrl ? "" : " empty"}`} style={item.coverUrl ? { backgroundImage: `url('${item.coverUrl}')` } : undefined}>
        {!item.coverUrl && initialsOf(item.brandName)}
      </Link>
      <div className="fx-row-main">
        <div className="fx-row-top">
          <span className={`fx-status ${TONE[item.group]}`}>{item.statusLabel}</span>
          <span className="fx-row-brand">{item.brandName}</span>
          {item.category && <span className="fx-row-cat">{item.category}</span>}
        </div>
        <Link href={item.href} className="fx-row-title">
          {item.title}
        </Link>
        <span className="fx-plats">
          {item.platform && (
            <span title={item.platform}>
              <PlatformBadge name={item.platform} iconOnly />
            </span>
          )}
          <span className="fx-type">
            {item.group === "applied" ? "Applied" : "Started"} {fmtDate(item.date)}
          </span>
        </span>
      </div>
      <div className="fx-row-stat">
        <small>{item.amountLabel}</small>
        <b className="gold">{item.amount ? fmtCurrencyLocalized(item.amount, country) : "—"}</b>
      </div>
      <div className="fx-row-stat">
        <small>{item.group === "applied" ? "Closes" : "Due"}</small>
        <Due item={item} />
      </div>
      <div className="fx-row-stat" />
      <div className="fx-actions">
        <Link href={item.href} className={`btn btn-sm ${item.group === "invites" || item.group === "active" ? "btn-gold" : "btn-secondary"}`}>
          {item.cta}
        </Link>
      </div>
    </article>
  );
}

export function MyCollaborationsBoard({ items, initialTab, country }: { items: MyCollabItem[]; initialTab: MyCollabGroup; country: string | null }) {
  const [tab, setTab] = useState<MyCollabGroup>(initialTab);
  const [q, setQ] = useState("");
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("latest");
  const [view, setView] = useState<"grid" | "list">("grid");

  const platformOptions = useMemo(() => Array.from(new Set(items.map((i) => i.platform).filter((p): p is string => !!p))).sort(), [items]);
  const categoryOptions = useMemo(() => Array.from(new Set(items.map((i) => i.category).filter((c): c is string => !!c))).sort(), [items]);

  const query = q.trim().toLowerCase();
  const base = items.filter((i) => {
    if (platforms.length && (!i.platform || !platforms.includes(i.platform))) return false;
    if (category && i.category !== category) return false;
    if (query && !`${i.title} ${i.brandName} ${i.platform ?? ""} ${i.category ?? ""}`.toLowerCase().includes(query)) return false;
    return true;
  });
  const countFor = (g: MyCollabGroup) => base.filter((i) => i.group === g).length;
  const list = base
    .filter((i) => i.group === tab)
    .sort((a, b) => {
      if (sort === "due") return (a.deadline ? new Date(a.deadline).getTime() : Infinity) - (b.deadline ? new Date(b.deadline).getTime() : Infinity);
      if (sort === "value") return (b.amount ?? 0) - (a.amount ?? 0);
      return a.date < b.date ? 1 : -1;
    });
  const active = TABS.find((t) => t.key === tab)!;

  const activeFilters: { key: string; label: string; clear: () => void }[] = [
    ...(query ? [{ key: "q", label: `“${q.trim()}”`, clear: () => setQ("") }] : []),
    ...platforms.map((p) => ({ key: `p-${p}`, label: p, clear: () => setPlatforms((xs) => xs.filter((x) => x !== p)) })),
    ...(category ? [{ key: "cat", label: category, clear: () => setCategory("") }] : []),
  ];
  const clearAll = () => {
    setQ("");
    setPlatforms([]);
    setCategory("");
  };

  return (
    <div className="fx">
      <div className="fx-bar">
        <div className="fx-bar-row">
          <label className="fx-search">
            <Icon name="search" size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search brands or collaborations…" aria-label="Search collaborations" />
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
            {TABS.map((t) => {
              const n = countFor(t.key);
              return (
                <button type="button" role="tab" aria-selected={tab === t.key} key={t.key} className={tab === t.key ? "active" : ""} onClick={() => setTab(t.key)}>
                  <Icon name={t.icon} size={13} /> {t.label} <span className={t.key === "invites" && n > 0 && tab !== t.key ? "hot" : ""}>{n}</span>
                </button>
              );
            })}
          </div>
          {platformOptions.length > 1 && (
            <div className="fx-plat-toggle" role="group" aria-label="Platforms">
              {platformOptions.map((p) => {
                const on = platforms.includes(p);
                return (
                  <button type="button" key={p} className={on ? "on" : ""} aria-pressed={on} title={p} onClick={() => setPlatforms((xs) => (on ? xs.filter((x) => x !== p) : [...xs, p]))}>
                    <PlatformBadge name={p} iconOnly />
                    <span>{p}</span>
                  </button>
                );
              })}
            </div>
          )}
          {categoryOptions.length > 1 && (
            <div className="fx-niche">
              <CustomSelect
                ariaLabel="Niche"
                value={category}
                onChange={setCategory}
                options={[{ label: "All niches", value: "" }, ...categoryOptions.map((c) => ({ label: c, value: c }))]}
              />
            </div>
          )}
        </div>
      </div>

      <div className="fx-summary">
        <span>
          <b>{list.length}</b> {active.label.toLowerCase()}
        </span>
        {activeFilters.map((f) => (
          <button type="button" key={f.key} className="fx-active" onClick={f.clear}>
            {f.label} <Icon name="close" size={10} />
          </button>
        ))}
        {activeFilters.length > 1 && (
          <button type="button" className="fx-clear" onClick={clearAll}>
            Clear all
          </button>
        )}
      </div>

      {list.length === 0 ? (
        <div className="fx-empty">
          <span className="fx-empty-ic">
            <Icon name={active.icon} size={24} />
          </span>
          <b>{query || activeFilters.length ? "No matches" : `No ${active.label.toLowerCase()} collaborations`}</b>
          <p>{query || activeFilters.length ? "Try another search or remove a filter." : active.empty}</p>
          {activeFilters.length > 0 ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={clearAll}>
              Clear filters
            </button>
          ) : (
            (tab === "invites" || tab === "applied") && (
              <Link href="/creator/campaigns" className="btn btn-gold btn-sm">
                Find collaborations
              </Link>
            )
          )}
        </div>
      ) : view === "grid" ? (
        <div className="fx-grid">
          {list.map((i) => (
            <Card item={i} country={country} key={i.key} />
          ))}
        </div>
      ) : (
        <div className="fx-list">
          {list.map((i) => (
            <Row item={i} country={country} key={i.key} />
          ))}
        </div>
      )}
    </div>
  );
}
