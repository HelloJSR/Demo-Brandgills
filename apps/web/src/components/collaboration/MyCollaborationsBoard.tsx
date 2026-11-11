"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons/Icon";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { PlatformFilterDropdown } from "@/components/ui/PlatformFilterDropdown";
import { NicheFilterDropdown } from "@/components/ui/NicheFilterDropdown";
import { ALL_LOCATIONS, CountryStateFilter, locationLabel, type LocationValue } from "@/components/ui/CountryStateFilter";
import { matchesRegion, parseLocation } from "@/lib/geo-regions";
import { DeadlineCountdown } from "@/components/campaigns/DeadlineCountdown";
import { fmtCurrencyLocalized, localToInr, currencyForCountry } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import { DatePicker } from "@/components/ui/DatePicker";
import { CAMPAIGN_PLATFORMS } from "@brandgills/shared";
import type { MyCollabGroup, MyCollabItem } from "@/lib/my-collaborations-data";
import { CAMPAIGN_TYPE_META } from "@brandgills/shared";
import { CollabCard, SaveHeart, useSavedCollabs } from "@/components/campaigns/CollabCard";

// Creator → My Collaborations: signed collaborations — active, completed
// and cancelled — with the same discover bar and cards as Find Collaborations.

const TABS: { key: MyCollabGroup; label: string; icon: IconName; empty: string }[] = [
  { key: "active", label: "Active", icon: "collab", empty: "Collaborations show up here once the agreement is signed by both you and the brand." },
  { key: "completed", label: "Completed", icon: "checkCircle", empty: "Completed collaborations will show up here." },
  {
    key: "cancelled",
    label: "Cancelled",
    icon: "close",
    empty: "Collaborations closed by you, the brand or BrandGills (for example an incomplete collaboration or a missed deadline) show up here.",
  },
];

const TONE: Record<MyCollabGroup, string> = { active: "active", completed: "done", cancelled: "muted" };

const SORT_OPTIONS = [
  { label: "Newest first", value: "latest" },
  { label: "Oldest first", value: "oldest" },
  { label: "Deadline: soonest", value: "due" },
  { label: "Deadline: latest", value: "dueLate" },
  { label: "Payout: high to low", value: "value" },
  { label: "Payout: low to high", value: "valueLow" },
];

const DEADLINE_OPTIONS = [
  { value: "", label: "Any deadline" },
  { value: "overdue", label: "Past deadline" },
  { value: "week", label: "Due in 7 days" },
  { value: "month", label: "Due in 30 days" },
  { value: "none", label: "No deadline" },
];

const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** Deadline window: "overdue" / "week" / "month" / "none", against today's date (YYYY-MM-DD). */
function inDeadlineWindow(deadline: string | null, win: string, today: string): boolean {
  if (!win) return true;
  if (win === "none") return !deadline;
  if (!deadline) return false;
  const day = deadline.slice(0, 10);
  if (win === "overdue") return day < today;
  return day >= today && day <= addDays(today, win === "week" ? 7 : 30);
}

function platformsOf(item: MyCollabItem): string[] {
  const all = item.platform ? [...item.platforms, item.platform] : item.platforms;
  return Array.from(new Set(all.flatMap((p) => p.split(",")).map((p) => p.trim()).filter(Boolean)));
}

function Due({ item }: { item: MyCollabItem }) {
  if (!item.deadline) return <b>—</b>;
  if (item.group === "completed" || item.group === "cancelled") return <b>{fmtDate(item.deadline)}</b>;
  return (
    <b title={fmtDate(item.deadline)}>
      <DeadlineCountdown to={item.deadline} compact label="left" endedLabel="Past due" />
    </b>
  );
}

const BADGE_TONE: Record<MyCollabGroup, string> = { active: "gold", completed: "green", cancelled: "muted" };
const typeLabel = (t: string | null) => (t ? (CAMPAIGN_TYPE_META[t as keyof typeof CAMPAIGN_TYPE_META]?.label.replace(/ Campaign$/, "") ?? t) : null);

function Card({ item, country, saved, onToggleSave }: { item: MyCollabItem; country: string | null; saved: boolean; onToggleSave: () => void }) {
  const live = item.group === "active";
  return (
    <CollabCard
      href={item.href}
      coverUrl={item.coverUrl}
      brand={{ name: item.brandName, logoUrl: item.brandAvatarUrl, verified: item.brandVerified }}
      chips={[item.category, typeLabel(item.campaignType)]}
      title={item.title}
      description={item.cancelReason ?? item.description}
      money={item.campaignType === "barter" ? "Barter" : item.amount ? fmtCurrencyLocalized(item.amount, country) : null}
      deadline={live ? item.deadline : null}
      timeText={live ? null : item.deadline ? fmtDate(item.deadline) : null}
      tags={[...item.deliverables, ...item.platforms].map((label) => ({ label }))}
      coverStart={<span className={`cc-badge ${BADGE_TONE[item.group]}`}>{item.statusLabel}</span>}
      aside={<SaveHeart on={saved} onToggle={onToggleSave} label={item.title} />}
    />
  );
}

function Row({ item, country }: { item: MyCollabItem; country: string | null }) {
  return (
    <article className="fx-row">
      <Link href={item.href} className={`fx-thumb${item.coverUrl ? "" : " empty"}`} style={item.coverUrl ? { backgroundImage: `url('${item.coverUrl}')` } : undefined}>
        {!item.coverUrl && <Icon name="campaigns" size={22} />}
      </Link>
      <div className="fx-row-main">
        <div className="fx-row-top">
          <span className={`fx-status ${TONE[item.group]}`}>{item.statusLabel}</span>
          <span className="fx-row-brand">{item.brandName}</span>
          {item.category && <span className="fx-row-cat">{item.category}</span>}
          {item.cancelReason && <span className="fx-row-cat">{item.cancelReason}</span>}
        </div>
        <Link href={item.href} className="fx-row-title">
          {item.title}
        </Link>
        <span className="fx-plats">
          {platformsOf(item).map((p) => (
            <span key={p} title={p}>
              <PlatformBadge name={p} iconOnly />
            </span>
          ))}
          <span className="fx-type">
            Started {fmtDate(item.date)}
          </span>
        </span>
      </div>
      <div className="fx-row-stat">
        <small>{item.amountLabel}</small>
        <b className="gold">{item.campaignType === "barter" ? "Barter" : item.amount ? fmtCurrencyLocalized(item.amount, country) : "—"}</b>
      </div>
      <div className="fx-row-stat">
        <small>Due</small>
        <Due item={item} />
      </div>
      <div className="fx-row-stat" />
      <div className="fx-actions">
        <Link href={item.href} className={`btn btn-sm ${item.group === "active" ? "btn-gold" : "btn-secondary"}`}>
          {item.cta}
        </Link>
      </div>
    </article>
  );
}

export function MyCollaborationsBoard({
  items,
  niches,
  initialTab,
  country,
  today,
}: {
  niches: string[];
  items: MyCollabItem[];
  initialTab: MyCollabGroup;
  country: string | null;
  /** YYYY-MM-DD, from the server, for the deadline windows. */
  today: string;
}) {
  const [tab, setTab] = useState<MyCollabGroup>(initialTab);
  const [q, setQ] = useState("");
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [region, setRegion] = useState<LocationValue>(ALL_LOCATIONS);
  const [categories, setCategories] = useState<string[]>([]);
  const [sort, setSort] = useState("latest");
  const [view, setView] = useState<"grid" | "list">("grid");
  const { saved, toggle: toggleSaved } = useSavedCollabs();
  // More filters: paid / barter, deadline window, start dates and payout (typed in the viewer's currency).
  const [kind, setKind] = useState("");
  const [deadlineWin, setDeadlineWin] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [minPay, setMinPay] = useState("");
  const [maxPay, setMaxPay] = useState("");
  const cur = currencyForCountry(country);
  const hasMore = !!(kind || deadlineWin || from || to || minPay || maxPay);
  const clearMore = () => {
    setKind("");
    setDeadlineWin("");
    setFrom("");
    setTo("");
    setMinPay("");
    setMaxPay("");
  };
  const minInr = minPay ? localToInr(Number(minPay), country) : null;
  const maxInr = maxPay ? localToInr(Number(maxPay), country) : null;

  const platformOptions = useMemo(() => Array.from(new Set([...CAMPAIGN_PLATFORMS, ...items.flatMap(platformsOf)])), [items]);
  const regions = useMemo(() => new Map(items.map((i) => [i, parseLocation(i.location)])), [items]);
  // Admin's niches, plus any other category already on a collaboration.
  const categoryOptions = useMemo(() => Array.from(new Set([...niches, ...items.map((i) => i.category).filter((c): c is string => !!c)])).sort((a, b) => a.localeCompare(b)), [items, niches]);

  const query = q.trim().toLowerCase();
  const base = items.filter((i) => {
    if (platforms.length && !platformsOf(i).some((p) => platforms.includes(p))) return false;
    if (!matchesRegion(i.location, regions.get(i)!, region)) return false;
    if (categories.length && !categories.includes(i.category ?? "")) return false;
    if (query && !`${i.title} ${i.brandName} ${platformsOf(i).join(" ")} ${i.category ?? ""}`.toLowerCase().includes(query)) return false;
    if (kind && (i.campaignType === "barter" ? "barter" : "paid") !== kind) return false;
    if (!inDeadlineWindow(i.deadline, deadlineWin, today)) return false;
    const started = i.date.slice(0, 10);
    if (from && started < from) return false;
    if (to && started > to) return false;
    if (minInr != null && (i.amount ?? 0) < minInr) return false;
    if (maxInr != null && (i.amount ?? 0) > maxInr) return false;
    return true;
  });
  const countFor = (g: MyCollabGroup) => base.filter((i) => i.group === g).length;
  const list = base
    .filter((i) => i.group === tab)
    .sort((a, b) => {
      if (sort === "due") return (a.deadline ? new Date(a.deadline).getTime() : Infinity) - (b.deadline ? new Date(b.deadline).getTime() : Infinity);
      if (sort === "dueLate") return (b.deadline ? new Date(b.deadline).getTime() : -Infinity) - (a.deadline ? new Date(a.deadline).getTime() : -Infinity);
      if (sort === "value") return (b.amount ?? 0) - (a.amount ?? 0);
      if (sort === "valueLow") return (a.amount ?? 0) - (b.amount ?? 0);
      if (sort === "oldest") return a.date < b.date ? -1 : 1;
      return a.date < b.date ? 1 : -1;
    });
  const active = TABS.find((t) => t.key === tab)!;

  const activeFilters: { key: string; label: string; clear: () => void }[] = [
    ...(query ? [{ key: "q", label: `“${q.trim()}”`, clear: () => setQ("") }] : []),
    ...platforms.map((p) => ({ key: `p-${p}`, label: p, clear: () => setPlatforms((xs) => xs.filter((x) => x !== p)) })),
    ...(region.country ? [{ key: "location", label: locationLabel(region), clear: () => setRegion(ALL_LOCATIONS) }] : []),
    ...categories.map((c) => ({ key: `cat-${c}`, label: c, clear: () => setCategories((xs) => xs.filter((x) => x !== c)) })),
  ];
  const clearAll = () => {
    setQ("");
    setPlatforms([]);
    setRegion(ALL_LOCATIONS);
    setCategories([]);
    clearMore();
  };
  const filtered = activeFilters.length > 0 || hasMore;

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
                  <Icon name={t.icon} size={13} /> {t.label} <span>{n}</span>
                </button>
              );
            })}
          </div>
          {platformOptions.length > 0 && <PlatformFilterDropdown options={platformOptions} selected={platforms} onChange={setPlatforms} />}
          <CountryStateFilter regions={Array.from(regions.values())} value={region} onChange={setRegion} />
          {categoryOptions.length > 1 && <NicheFilterDropdown options={categoryOptions} selected={categories} onChange={setCategories} />}
        </div>

        <div className="fx-bar-row wrap ag-filters">
          <div className="ag-filter">
            <CustomSelect ariaLabel="Type" value={kind} onChange={setKind} options={[{ value: "", label: "Paid & Barter" }, { value: "paid", label: "Paid" }, { value: "barter", label: "Barter" }]} />
          </div>
          <div className="ag-filter">
            <CustomSelect ariaLabel="Deadline" value={deadlineWin} onChange={setDeadlineWin} options={DEADLINE_OPTIONS} />
          </div>
          <div className="ag-filter ag-date">
            <DatePicker name="mc_from" value={from} onChange={setFrom} max={to || undefined} placeholder="Started from" />
          </div>
          <div className="ag-filter ag-date">
            <DatePicker name="mc_to" value={to} onChange={setTo} min={from || undefined} placeholder="Started to" />
          </div>
          <input className="ag-amount" type="number" min="0" inputMode="decimal" value={minPay} onChange={(e) => setMinPay(e.target.value)} placeholder={`Min ${cur.code}`} aria-label="Minimum payout" />
          <input className="ag-amount" type="number" min="0" inputMode="decimal" value={maxPay} onChange={(e) => setMaxPay(e.target.value)} placeholder={`Max ${cur.code}`} aria-label="Maximum payout" />
          {hasMore && (
            <button type="button" className="fx-clear" onClick={clearMore}>
              Clear filters
            </button>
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
          <b>{filtered ? "No matches" : `No ${active.label.toLowerCase()} collaborations`}</b>
          <p>{filtered ? "Try another search or remove a filter." : active.empty}</p>
          {filtered ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={clearAll}>
              Clear filters
            </button>
          ) : (
            tab === "active" && (
              <Link href="/creator/campaigns" className="btn btn-gold btn-sm">
                Find collaborations
              </Link>
            )
          )}
        </div>
      ) : view === "grid" ? (
        <div className="fx-grid">
          {list.map((i) => (
            <Card item={i} country={country} key={i.key} saved={saved.has(i.key)} onToggleSave={() => toggleSaved(i.key)} />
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
