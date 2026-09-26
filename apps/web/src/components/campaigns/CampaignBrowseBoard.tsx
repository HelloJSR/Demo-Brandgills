"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useGlobalSearch } from "@/components/shell/SearchContext";
import { DeadlineCountdown } from "@/components/campaigns/DeadlineCountdown";
import { initialsOf, fmtDate, fmtDateRange } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { COLLAB_STAGE_LABEL, CAMPAIGN_TYPE_META } from "@brandgills/shared";
import type { CampaignBoardItem, CampaignBoardStatus } from "@/lib/creator-campaigns-data";
import { UnlockButton } from "@/components/access/UnlockButton";
import { unlockCampaignBrand } from "@/lib/actions/access";

// Creator → Find Collaborations: a sticky "discover" bar (search, status,
// platforms, type, categories, sort, view) over a grid or list of briefs.

type Tab = "all" | CampaignBoardStatus;
const TABS: { key: Tab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "open", label: "Open to apply" },
  { key: "applied", label: "Applied" },
  { key: "active", label: "Active" },
  { key: "completed", label: "Completed" },
];

const SORT_OPTIONS = [
  { label: "Newest first", value: "newest" },
  { label: "Best fit for me", value: "fit" },
  { label: "Highest payout", value: "budget_high" },
  { label: "Closing soonest", value: "deadline_soon" },
];

export function StatusBadge({ status, stage }: { status: CampaignBoardStatus; stage: string | null }) {
  if (status === "open") return <span className="badge badge-gold">Open to Apply</span>;
  if (status === "applied") return <span className="badge badge-info">Applied</span>;
  if (status === "rejected") return <span className="badge badge-neutral">Not Selected</span>;
  if (status === "completed") return <span className="badge badge-success">Completed</span>;
  return <span className="badge badge-warning">{stage ? COLLAB_STAGE_LABEL[stage as keyof typeof COLLAB_STAGE_LABEL] : "Active"}</span>;
}

function statusPill(item: CampaignBoardItem): { label: string; tone: string } {
  if (item.status === "open") return { label: "Open", tone: "open" };
  if (item.status === "applied") return { label: "Applied", tone: "info" };
  if (item.status === "rejected") return { label: "Not selected", tone: "muted" };
  if (item.status === "completed") return { label: "Completed", tone: "done" };
  return { label: item.collabStage ? (COLLAB_STAGE_LABEL[item.collabStage] ?? "Active") : "Active", tone: "active" };
}

const payoutOf = (i: CampaignBoardItem) => (i.campaign.budget ? Math.round(Number(i.campaign.budget) / Math.max(1, i.campaign.creator_slots)) : null);
const typeLabel = (t: string) => CAMPAIGN_TYPE_META[t as keyof typeof CAMPAIGN_TYPE_META]?.label.replace(/ Campaign$/, "") ?? t;

function FitPill({ score }: { score: number | null }) {
  if (score === null) return null;
  return (
    <span className={`fx-fit ${score >= 75 ? "good" : score >= 50 ? "ok" : "low"}`} title="How well your stats match this brief">
      <Icon name="ai" size={10} /> {score}% fit
    </span>
  );
}

function Actions({ item }: { item: CampaignBoardItem }) {
  const c = item.campaign;
  return (
    <div className="fx-actions">
      {item.status === "open" ? (
        item.brandLocked ? (
          <UnlockButton action={unlockCampaignBrand.bind(null, c.id)} credits={item.brandUnlockCost} label="Unlock to apply" what="the brand behind this collaboration" />
        ) : (
          <Link href={`/creator/campaigns/${c.id}/apply`} className="btn btn-gold btn-sm">
            Apply now
          </Link>
        )
      ) : item.collaborationId ? (
        <Link href={`/creator/collaborations/${item.collaborationId}`} className="btn btn-gold btn-sm">
          Open
        </Link>
      ) : null}
      <Link href={`/creator/campaigns/${c.id}`} className="btn btn-secondary btn-sm">
        Details
      </Link>
    </div>
  );
}

function Deadline({ item }: { item: CampaignBoardItem }) {
  const d = item.campaign.application_deadline;
  if (item.status !== "open") return <b>{fmtDateRange(item.campaign.start_date, d)}</b>;
  if (!d) return <b>Rolling</b>;
  return (
    <b title={fmtDate(d)}>
      <DeadlineCountdown to={d} compact label="left" endedLabel="Closed" />
    </b>
  );
}

function Card({ item, country }: { item: CampaignBoardItem; country: string | null }) {
  const c = item.campaign;
  const pill = statusPill(item);
  const payout = payoutOf(item);
  return (
    <article className="fx-card">
      <Link href={`/creator/campaigns/${c.id}`} className={`fx-cover${c.cover_url ? "" : " empty"}`} style={c.cover_url ? { backgroundImage: `url('${c.cover_url}')` } : undefined}>
        <span className="fx-cover-top">
          {c.category && <span className="fx-chip">{c.category}</span>}
          <span className={`fx-status ${pill.tone}`}>{pill.label}</span>
        </span>
        <span className="fx-cover-bottom">
          <span className="fx-brand">
            <span className="fx-brand-av">{item.brandLocked ? <Icon name="lock" size={11} /> : initialsOf(item.brandName)}</span>
            <span className={item.brandLocked ? "locked" : ""}>{item.brandName}</span>
          </span>
          <FitPill score={item.fitScore} />
        </span>
      </Link>
      <div className="fx-body">
        <h3 className="fx-title">
          <Link href={`/creator/campaigns/${c.id}`}>{c.title}</Link>
        </h3>
        <div className="fx-meta">
          <span className="fx-type">{typeLabel(c.campaign_type)}</span>
          <span className="fx-plats">
            {c.platforms.slice(0, 4).map((p) => (
              <span key={p} title={p}>
                <PlatformBadge name={p} iconOnly />
              </span>
            ))}
            {c.platforms.length > 4 && <small>+{c.platforms.length - 4}</small>}
          </span>
          <span className="fx-applicants">
            <Icon name="users" size={11} /> {item.applicantCount}
          </span>
        </div>
        <div className="fx-money">
          <div>
            <small>Payout</small>
            <b className="gold">{payout ? fmtCurrencyLocalized(payout, country) : typeLabel(c.campaign_type)}</b>
            {payout ? <span>per creator</span> : null}
          </div>
          <div>
            <small>{item.status === "open" ? "Apply by" : "Timeline"}</small>
            <Deadline item={item} />
            <span>{item.status === "open" && c.application_deadline ? fmtDate(c.application_deadline) : " "}</span>
          </div>
        </div>
        <Actions item={item} />
      </div>
    </article>
  );
}

function Row({ item, country }: { item: CampaignBoardItem; country: string | null }) {
  const c = item.campaign;
  const pill = statusPill(item);
  const payout = payoutOf(item);
  return (
    <article className="fx-row">
      <Link href={`/creator/campaigns/${c.id}`} className={`fx-thumb${c.cover_url ? "" : " empty"}`} style={c.cover_url ? { backgroundImage: `url('${c.cover_url}')` } : undefined}>
        {!c.cover_url && (item.brandLocked ? <Icon name="lock" size={14} /> : initialsOf(item.brandName))}
      </Link>
      <div className="fx-row-main">
        <div className="fx-row-top">
          <span className={`fx-status ${pill.tone}`}>{pill.label}</span>
          <span className={`fx-row-brand${item.brandLocked ? " locked" : ""}`}>{item.brandName}</span>
          {c.category && <span className="fx-row-cat">{c.category}</span>}
        </div>
        <Link href={`/creator/campaigns/${c.id}`} className="fx-row-title">
          {c.title}
        </Link>
        <span className="fx-plats">
          {c.platforms.map((p) => (
            <span key={p} title={p}>
              <PlatformBadge name={p} iconOnly />
            </span>
          ))}
          <span className="fx-type">{typeLabel(c.campaign_type)}</span>
        </span>
      </div>
      <div className="fx-row-stat">
        <small>Payout</small>
        <b className="gold">{payout ? fmtCurrencyLocalized(payout, country) : "—"}</b>
      </div>
      <div className="fx-row-stat">
        <small>{item.status === "open" ? "Apply by" : "Timeline"}</small>
        <Deadline item={item} />
      </div>
      <div className="fx-row-stat fit">
        <FitPill score={item.fitScore} />
      </div>
      <Actions item={item} />
    </article>
  );
}

export function CampaignBrowseBoard({ items, country }: { items: CampaignBoardItem[]; country: string | null }) {
  const { query: search, setQuery: setSearch } = useGlobalSearch();
  const [tab, setTab] = useState<Tab>("all");
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [category, setCategory] = useState("");
  const [type, setType] = useState("");
  const [sort, setSort] = useState("newest");
  const [view, setView] = useState<"grid" | "list">("grid");

  const platformOptions = useMemo(() => Array.from(new Set(items.flatMap((i) => i.campaign.platforms))).sort(), [items]);
  const categoryOptions = useMemo(() => Array.from(new Set(items.map((i) => i.campaign.category).filter((c): c is string => !!c))).sort(), [items]);
  const typeOptions = useMemo(() => Array.from(new Set(items.map((i) => i.campaign.campaign_type))), [items]);

  const q = search.trim().toLowerCase();
  const base = items.filter((i) => {
    if (platforms.length && !platforms.some((p) => i.campaign.platforms.includes(p))) return false;
    if (category && i.campaign.category !== category) return false;
    if (type && i.campaign.campaign_type !== type) return false;
    if (q && !`${i.campaign.title} ${i.brandName} ${i.campaign.category ?? ""}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const countFor = (t: Tab) => (t === "all" ? base.length : base.filter((i) => i.status === t || (t === "applied" && i.status === "rejected")).length);
  const filtered = base.filter((i) => tab === "all" || i.status === tab || (tab === "applied" && i.status === "rejected"));

  const sorted = [...filtered].sort((a, b) => {
    if (sort === "fit") return (b.fitScore ?? -1) - (a.fitScore ?? -1);
    if (sort === "budget_high") return (payoutOf(b) ?? 0) - (payoutOf(a) ?? 0);
    if (sort === "deadline_soon") {
      const ad = a.campaign.application_deadline ? new Date(a.campaign.application_deadline).getTime() : Infinity;
      const bd = b.campaign.application_deadline ? new Date(b.campaign.application_deadline).getTime() : Infinity;
      return ad - bd;
    }
    return new Date(b.campaign.created_at).getTime() - new Date(a.campaign.created_at).getTime();
  });

  const activeFilters: { key: string; label: string; clear: () => void }[] = [
    ...(q ? [{ key: "q", label: `“${search.trim()}”`, clear: () => setSearch("") }] : []),
    ...platforms.map((p) => ({ key: `p-${p}`, label: p, clear: () => setPlatforms((xs) => xs.filter((x) => x !== p)) })),
    ...(category ? [{ key: "cat", label: category, clear: () => setCategory("") }] : []),
    ...(type ? [{ key: "type", label: typeLabel(type), clear: () => setType("") }] : []),
  ];
  const clearAll = () => {
    setSearch("");
    setPlatforms([]);
    setCategory("");
    setType("");
  };

  return (
    <div className="fx">
      <div className="fx-bar">
        <div className="fx-bar-row">
          <label className="fx-search">
            <Icon name="search" size={16} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by brand, collaboration or niche…" aria-label="Search collaborations" />
            {search && (
              <button type="button" onClick={() => setSearch("")} aria-label="Clear search">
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
              if (t.key !== "all" && n === 0 && tab !== t.key) return null;
              return (
                <button type="button" role="tab" aria-selected={tab === t.key} key={t.key} className={tab === t.key ? "active" : ""} onClick={() => setTab(t.key)}>
                  {t.label} <span>{n}</span>
                </button>
              );
            })}
          </div>
          {platformOptions.length > 1 && (
            <div className="fx-plat-toggle" role="group" aria-label="Platforms">
              {platformOptions.map((p) => {
                const on = platforms.includes(p);
                return (
                  <button
                    type="button"
                    key={p}
                    className={on ? "on" : ""}
                    aria-pressed={on}
                    title={p}
                    onClick={() => setPlatforms((xs) => (on ? xs.filter((x) => x !== p) : [...xs, p]))}
                  >
                    <PlatformBadge name={p} iconOnly />
                    <span>{p}</span>
                  </button>
                );
              })}
            </div>
          )}
          {typeOptions.length > 1 && (
            <div className="fx-seg" role="group" aria-label="Collaboration type">
              <button type="button" className={type === "" ? "active" : ""} onClick={() => setType("")}>
                Any type
              </button>
              {typeOptions.map((t) => (
                <button type="button" key={t} className={type === t ? "active" : ""} onClick={() => setType(t)}>
                  {typeLabel(t)}
                </button>
              ))}
            </div>
          )}
        </div>

        {categoryOptions.length > 1 && (
          <div className="fx-cats" role="group" aria-label="Categories">
            <button type="button" className={category === "" ? "active" : ""} onClick={() => setCategory("")}>
              All niches
            </button>
            {categoryOptions.map((c) => (
              <button type="button" key={c} className={category === c ? "active" : ""} onClick={() => setCategory(category === c ? "" : c)}>
                {c}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="fx-summary">
        <span>
          <b>{sorted.length}</b> collaboration{sorted.length === 1 ? "" : "s"}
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

      {sorted.length === 0 ? (
        <div className="fx-empty">
          <span className="fx-empty-ic">
            <Icon name="campaigns" size={24} />
          </span>
          <b>No collaborations match</b>
          <p>Try another tab, or remove a filter.</p>
          {activeFilters.length > 0 && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={clearAll}>
              Clear filters
            </button>
          )}
        </div>
      ) : view === "grid" ? (
        <div className="fx-grid">
          {sorted.map((i) => (
            <Card item={i} country={country} key={i.campaign.id} />
          ))}
        </div>
      ) : (
        <div className="fx-list">
          {sorted.map((i) => (
            <Row item={i} country={country} key={i.campaign.id} />
          ))}
        </div>
      )}
    </div>
  );
}
