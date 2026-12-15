"use client";

import { useMemo, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DatePicker } from "@/components/ui/DatePicker";
import { CollabCard, SavedHeart } from "@/components/campaigns/CollabCard";
import { currencyForCountry, fmtCurrencyLocalized, localToInr } from "@/lib/currency";
import { CAMPAIGN_TYPE_META, CAMPAIGN_VISIBILITY_META } from "@brandgills/shared";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

// Brand → Create Campaign: the brand's own briefs with search, status, type, dates, budget and sorting.

export interface BrandCampaignCard {
  id: string;
  title: string;
  description: string | null;
  cover_url: string | null;
  category: string | null;
  campaign_type: string;
  visibility: string;
  status: string;
  budget: number | null;
  creator_slots: number;
  application_deadline: string | null;
  created_at: string;
  deliverables: string[];
  platforms: string[];
}

// Status badge colour on the card cover.
const STATUS_TONE: Record<string, "muted" | "green" | "gold" | "red" | "blue"> = {
  draft: "muted",
  published: "blue",
  applications_open: "green",
  paused: "muted",
  creator_selection: "gold",
  negotiation: "gold",
  agreement_pending: "gold",
  in_progress: "gold",
  content_review: "gold",
  completed: "green",
  cancelled: "red",
  archived: "muted",
};

const GROUPS: { key: string; label: string; statuses: string[] }[] = [
  { key: "all", label: "All", statuses: [] },
  { key: "live", label: "Accepting creators", statuses: ["published", "applications_open"] },
  { key: "running", label: "In progress", statuses: ["creator_selection", "negotiation", "agreement_pending", "in_progress", "content_review"] },
  { key: "paused", label: "Paused", statuses: ["paused"] },
  { key: "draft", label: "Drafts", statuses: ["draft"] },
  { key: "completed", label: "Completed", statuses: ["completed"] },
  { key: "cancelled", label: "Cancelled", statuses: ["cancelled"] },
];

const inGroup = (c: BrandCampaignCard, key: string) => key === "all" || !!GROUPS.find((g) => g.key === key)?.statuses.includes(c.status);

const SORT_OPTIONS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "deadline", label: "Deadline: soonest" },
  { value: "budget_high", label: "Budget: high to low" },
  { value: "budget_low", label: "Budget: low to high" },
];

export function BrandCampaignsBoard({
  campaigns,
  brand,
  country,
}: {
  campaigns: BrandCampaignCard[];
  brand: { name: string; logoUrl: string | null; verified: boolean };
  country: string | null;
}) {
  const [group, setGroup] = useState("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("newest");
  const [kind, setKind] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [minBudget, setMinBudget] = useState("");
  const [maxBudget, setMaxBudget] = useState("");
  const cur = currencyForCountry(country);
  const hasMore = !!(q || kind || from || to || minBudget || maxBudget);
  const clearMore = () => {
    setQ("");
    setKind("");
    setFrom("");
    setTo("");
    setMinBudget("");
    setMaxBudget("");
  };

  const searched = useMemo(() => {
    const query = q.trim().toLowerCase();
    const minInr = minBudget ? localToInr(Number(minBudget), country) : null;
    const maxInr = maxBudget ? localToInr(Number(maxBudget), country) : null;
    return campaigns.filter((c) => {
      if (query && !`${c.title} ${c.category ?? ""} ${c.platforms.join(" ")}`.toLowerCase().includes(query)) return false;
      if (kind && c.campaign_type !== kind) return false;
      const made = c.created_at.slice(0, 10);
      if (from && made < from) return false;
      if (to && made > to) return false;
      if (minInr != null && Number(c.budget ?? 0) < minInr) return false;
      if (maxInr != null && Number(c.budget ?? 0) > maxInr) return false;
      return true;
    });
  }, [campaigns, q, kind, from, to, minBudget, maxBudget, country]);

  const list = useMemo(
    () =>
      searched
        .filter((c) => inGroup(c, group))
        .sort((a, b) => {
          if (sort === "oldest") return a.created_at.localeCompare(b.created_at);
          if (sort === "deadline") return (a.application_deadline ?? "9999").localeCompare(b.application_deadline ?? "9999");
          if (sort === "budget_high") return Number(b.budget ?? 0) - Number(a.budget ?? 0);
          if (sort === "budget_low") return Number(a.budget ?? 0) - Number(b.budget ?? 0);
          return b.created_at.localeCompare(a.created_at);
        }),
    [searched, group, sort],
  );

  return (
    <div>
      <div className="fx-bar fx-inline mb-16">
        <div className="fx-bar-row">
          <label className="fx-search">
            <Icon name="search" size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search campaigns, niches or platforms…" aria-label="Search campaigns" />
            <FieldSuggest kind="campaign_search" />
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
        </div>
        <div className="fx-bar-row wrap ag-filters">
          <div className="ag-filter">
            <CustomSelect ariaLabel="Type" value={kind} onChange={setKind} options={[{ value: "", label: "Paid & Barter" }, { value: "paid", label: "Paid" }, { value: "barter", label: "Barter" }]} />
          </div>
          <div className="ag-filter ag-date">
            <DatePicker name="cmp_from" value={from} onChange={setFrom} max={to || undefined} placeholder="Created from" />
          </div>
          <div className="ag-filter ag-date">
            <DatePicker name="cmp_to" value={to} onChange={setTo} min={from || undefined} placeholder="Created to" />
          </div>
          <input className="ag-amount" type="number" min="0" inputMode="decimal" value={minBudget} onChange={(e) => setMinBudget(e.target.value)} placeholder={`Min ${cur.code}`} aria-label="Minimum budget" />
          <input className="ag-amount" type="number" min="0" inputMode="decimal" value={maxBudget} onChange={(e) => setMaxBudget(e.target.value)} placeholder={`Max ${cur.code}`} aria-label="Maximum budget" />
          {hasMore && (
            <button type="button" className="fx-clear" onClick={clearMore}>
              Clear filters
            </button>
          )}
        </div>
        <div className="fx-bar-row wrap">
          <div className="fx-tabs" role="tablist">
            {GROUPS.map((g) => {
              const n = searched.filter((c) => inGroup(c, g.key)).length;
              if (g.key !== "all" && n === 0 && group !== g.key) return null;
              return (
                <button type="button" role="tab" aria-selected={group === g.key} key={g.key} className={group === g.key ? "active" : ""} onClick={() => setGroup(g.key)}>
                  {g.label} <span>{n}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="fx-empty">
          <span className="fx-empty-ic">
            <Icon name="campaigns" size={24} />
          </span>
          <b>No matches</b>
          <p>Try another search, tab or filter.</p>
          {hasMore && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={clearMore}>
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="fx-grid">
          {list.map((c) => {
            const payoutPerCreator = c.budget ? Math.round(Number(c.budget) / Math.max(1, c.creator_slots)) : null;
            const typeMeta = CAMPAIGN_TYPE_META[c.campaign_type as keyof typeof CAMPAIGN_TYPE_META];
            const visMeta = CAMPAIGN_VISIBILITY_META[c.visibility as keyof typeof CAMPAIGN_VISIBILITY_META];
            return (
              <CollabCard
                key={c.id}
                href={`/brand/campaigns/${c.id}`}
                coverUrl={c.cover_url}
                brand={brand}
                chips={[c.category, typeMeta?.label.replace(/ Campaign$/, "") ?? c.campaign_type]}
                title={c.title}
                description={c.description}
                money={c.campaign_type === "barter" ? "Barter" : payoutPerCreator ? fmtCurrencyLocalized(payoutPerCreator, country) : null}
                deadline={c.application_deadline}
                tags={[...c.deliverables, ...c.platforms].map((label) => ({ label }))}
                coverStart={<span className={`cc-badge ${STATUS_TONE[c.status] ?? "muted"}`}>{c.status.replace(/_/g, " ").replace(/^./, (m) => m.toUpperCase())}</span>}
                coverEnd={c.visibility !== "public" && visMeta ? <span className="cc-badge muted">{visMeta.label}</span> : null}
                aside={<SavedHeart id={c.id} label={c.title} />}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
