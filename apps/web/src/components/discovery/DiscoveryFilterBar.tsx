"use client";

import type { ReactNode } from "react";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { Icon } from "@/components/icons/Icon";
import { ALL_LOCATIONS, CountryStateFilter, type LocationValue } from "@/components/ui/CountryStateFilter";
import type { Region } from "@/lib/geo-regions";
import { fmtCurrencyLocalized } from "@/lib/currency";

export type DiscoverySortBy = "relevance" | "followers_desc" | "engagement_desc" | "rating_desc" | "price_asc";

export interface DiscoveryFilters {
  category: string;
  platform: string;
  location: LocationValue;
  language: string;
  nationality: string;
  minFollowers: number;
  maxFollowers: number;
  minEngagement: number;
  maxPrice: number;
  minRating: number;
  verifiedOnly: boolean;
  availableOnly: boolean;
  sortBy: DiscoverySortBy;
}

export const DEFAULT_FILTERS: DiscoveryFilters = {
  category: "",
  platform: "",
  location: ALL_LOCATIONS,
  language: "",
  nationality: "",
  minFollowers: 0,
  maxFollowers: Infinity,
  minEngagement: 0,
  maxPrice: Infinity,
  minRating: 0,
  verifiedOnly: false,
  availableOnly: false,
  sortBy: "relevance",
};

const FOLLOWERS_PRESETS = [
  { label: "Any Followers", value: 0 },
  { label: "1K+", value: 1000 },
  { label: "10K+", value: 10000 },
  { label: "50K+", value: 50000 },
  { label: "100K+", value: 100000 },
  { label: "250K+", value: 250000 },
  { label: "500K+", value: 500000 },
];
const ENGAGEMENT_PRESETS = [
  { label: "Any Engagement", value: 0 },
  { label: "1%+", value: 1 },
  { label: "2%+", value: 2 },
  { label: "3%+", value: 3 },
  { label: "5%+", value: 5 },
  { label: "8%+", value: 8 },
];
// Values are INR (like price_from); labels are shown in the brand's currency.
const PRICE_PRESETS = [
  { label: "Any Budget", value: Infinity },
  { label: "Under", value: 5000 },
  { label: "Under", value: 15000 },
  { label: "Under", value: 30000 },
  { label: "Under", value: 50000 },
];
const RATING_PRESETS = [
  { label: "Any Rating", value: 0 },
  { label: "4+ Stars", value: 4 },
  { label: "4.5+ Stars", value: 4.5 },
  { label: "5 Stars only", value: 5 },
];
export const SORT_PRESETS: { label: string; value: DiscoverySortBy }[] = [
  { label: "Most Relevant", value: "relevance" },
  { label: "Most Followers", value: "followers_desc" },
  { label: "Highest Engagement", value: "engagement_desc" },
  { label: "Highest Rated", value: "rating_desc" },
  { label: "Price: Low to High", value: "price_asc" },
];

/** A quick follower filter (Admin → Influencer Tiers): max null = no top. */
export type DiscoveryTierChip = { label: string; min: number; max: number | null };

// Used when the page doesn't pass the admin's tiers.
const DEFAULT_TIER_CHIPS: DiscoveryTierChip[] = [
  { label: "Starter (0 – 1K)", min: 0, max: 999 },
  { label: "Nano (1K – 10K)", min: 1000, max: 9999 },
  { label: "Micro (10K – 50K)", min: 10000, max: 49999 },
  { label: "Mid (50K – 250K)", min: 50000, max: 249999 },
  { label: "Macro (250K – 1M)", min: 250000, max: 999999 },
  { label: "Mega (1M+)", min: 1000000, max: null },
];

export function countActiveFilters(filters: DiscoveryFilters): number {
  let n = 0;
  if (filters.category) n++;
  if (filters.platform) n++;
  if (filters.location.country) n++;
  if (filters.language) n++;
  if (filters.nationality) n++;
  if (filters.minFollowers > 0 || filters.maxFollowers !== Infinity) n++;
  if (filters.minEngagement > 0) n++;
  if (filters.maxPrice !== Infinity) n++;
  if (filters.minRating > 0) n++;
  if (filters.verifiedOnly) n++;
  if (filters.availableOnly) n++;
  return n;
}

function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="filter-field">
      <span className="filter-field-label">{label}</span>
      {children}
    </div>
  );
}

export function DiscoveryFilterBar({
  expanded,
  onApplied,
  draft,
  applied,
  onDraftChange,
  onApply,
  onClear,
  onQuickToggle,
  categoryOptions,
  platformOptions,
  regions,
  languageOptions,
  nationalityOptions = [],
  country,
  tierChips = DEFAULT_TIER_CHIPS,
}: {
  /** Admin → Influencer Tiers, as quick follower filters. */
  tierChips?: DiscoveryTierChip[];
  draft: DiscoveryFilters;
  applied: DiscoveryFilters;
  /** The full filter grid shows only when the "Filters" button is open. */
  expanded: boolean;
  onApplied: () => void;
  onDraftChange: (filters: DiscoveryFilters) => void;
  onApply: () => void;
  onClear: () => void;
  onQuickToggle: (patch: Partial<DiscoveryFilters>) => void;
  categoryOptions: string[];
  platformOptions: string[];
  /** Parsed creator locations: the location picker shows how many creators are in each place. */
  regions: Region[];
  languageOptions: string[];
  /** Nationalities found among the creators: ISO code and country name. */
  nationalityOptions?: { value: string; label: string }[];
  /** Brand's country — budget labels are shown in its currency. */
  country: string | null;
}) {
  function set<K extends keyof DiscoveryFilters>(key: K, value: DiscoveryFilters[K]) {
    onDraftChange({ ...draft, [key]: value });
  }

  const activeCount = countActiveFilters(applied);
  const isTopRated = applied.minRating === 4.5;
  const FOLLOWER_TIERS = tierChips.map((t) => ({ label: t.label, min: t.min, max: t.max ?? Infinity }));
  const activeTier = FOLLOWER_TIERS.find((t) => t.min === applied.minFollowers && t.max === applied.maxFollowers);

  return (
    <div className={`discovery-filter-bar${expanded ? " expanded" : " collapsed"}`}>
      {expanded && (
      <div className="filter-bar-row">

        <FilterField label="Category">
          <CustomSelect
            ariaLabel="Category"
            icon="target"
            value={draft.category}
            onChange={(v) => set("category", v)}
            options={[{ label: "All Categories", value: "" }, ...categoryOptions.map((c) => ({ label: c, value: c }))]}
          />
        </FilterField>
        <FilterField label="Platform">
          <CustomSelect
            ariaLabel="Platform"
            icon="social"
            value={draft.platform}
            onChange={(v) => set("platform", v)}
            options={[{ label: "All Platforms", value: "" }, ...platformOptions.map((p) => ({ label: p, value: p }))]}
          />
        </FilterField>
        <FilterField label="Location">
          <CountryStateFilter regions={regions} value={draft.location} onChange={(v) => set("location", v)} />
        </FilterField>
        <FilterField label="Language">
          <CustomSelect
            ariaLabel="Language"
            icon="chat"
            value={draft.language}
            onChange={(v) => set("language", v)}
            options={[{ label: "All Languages", value: "" }, ...languageOptions.map((l) => ({ label: l, value: l }))]}
          />
        </FilterField>
        <FilterField label="Nationality">
          <CustomSelect
            ariaLabel="Nationality"
            icon="flag"
            value={draft.nationality}
            onChange={(v) => set("nationality", v)}
            options={[{ label: "All Nationalities", value: "" }, ...nationalityOptions]}
          />
        </FilterField>
        <FilterField label="Followers">
          <CustomSelect
            ariaLabel="Minimum followers"
            icon="users"
            value={String(draft.minFollowers)}
            onChange={(v) => onDraftChange({ ...draft, minFollowers: Number(v), maxFollowers: Infinity })}
            options={FOLLOWERS_PRESETS.map((o) => ({ label: o.label, value: String(o.value) }))}
          />
        </FilterField>
        <FilterField label="Engagement">
          <CustomSelect
            ariaLabel="Minimum engagement"
            icon="trendUp"
            value={String(draft.minEngagement)}
            onChange={(v) => set("minEngagement", Number(v))}
            options={ENGAGEMENT_PRESETS.map((o) => ({ label: o.label, value: String(o.value) }))}
          />
        </FilterField>
        <FilterField label="Budget (Per Post)">
          <CustomSelect
            ariaLabel="Maximum price"
            icon="wallet"
            value={String(draft.maxPrice)}
            onChange={(v) => set("maxPrice", Number(v))}
            options={PRICE_PRESETS.map((o) => ({
              label: o.value === Infinity ? o.label : `${o.label} ${fmtCurrencyLocalized(o.value, country).replace(/[.,]00$/, "")}`,
              value: String(o.value),
            }))}
          />
        </FilterField>
        <FilterField label="Rating">
          <CustomSelect
            ariaLabel="Minimum rating"
            icon="star"
            value={String(draft.minRating)}
            onChange={(v) => set("minRating", Number(v))}
            options={RATING_PRESETS.map((o) => ({ label: o.label, value: String(o.value) }))}
          />
        </FilterField>
      </div>
      )}

      <div className="filter-bar-quick">
        <button
          type="button"
          className={`filter-chip filter-chip-verified${applied.verifiedOnly ? " active" : ""}`}
          onClick={() => onQuickToggle({ verifiedOnly: !applied.verifiedOnly })}
        >
          <Icon name="checkCircle" size={12} /> Verified
        </button>
        <button
          type="button"
          className={`filter-chip filter-chip-available filter-chip-dot${applied.availableOnly ? " active" : ""}`}
          onClick={() => onQuickToggle({ availableOnly: !applied.availableOnly })}
        >
          Available
        </button>
        <button
          type="button"
          className={`filter-chip filter-chip-top-rated${isTopRated ? " active" : ""}`}
          onClick={() => onQuickToggle({ minRating: isTopRated ? 0 : 4.5 })}
        >
          <Icon name="star" size={12} /> Top Rated
        </button>
        {FOLLOWER_TIERS.map((t) => (
          <button
            type="button"
            key={t.label}
            className={`filter-chip${activeTier?.label === t.label ? " active" : ""}`}
            onClick={() =>
              onQuickToggle(
                activeTier?.label === t.label ? { minFollowers: 0, maxFollowers: Infinity } : { minFollowers: t.min, maxFollowers: t.max },
              )
            }
          >
            <Icon name="users" size={12} /> {t.label}
          </button>
        ))}

        <div className="filter-bar-quick-actions">
          {activeCount > 0 && (
            <button type="button" className="filter-clear-link" onClick={onClear}>
              <Icon name="close" size={11} /> Clear All
            </button>
          )}
          {expanded && (
            <button
              type="button"
              className="btn btn-gold btn-sm"
              onClick={() => {
                onApply();
                onApplied();
              }}
            >
              <Icon name="filter" size={13} /> Apply Filters
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
