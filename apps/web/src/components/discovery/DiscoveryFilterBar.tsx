"use client";

import { CustomSelect } from "@/components/ui/CustomSelect";
import { ThemeCheckbox } from "@/components/ui/ThemeCheckbox";

export interface DiscoveryFilters {
  category: string;
  platform: string;
  location: string;
  minFollowers: number;
  minEngagement: number;
  maxPrice: number;
  minRating: number;
  verifiedOnly: boolean;
  availableOnly: boolean;
}

export const DEFAULT_FILTERS: DiscoveryFilters = {
  category: "",
  platform: "",
  location: "",
  minFollowers: 0,
  minEngagement: 0,
  maxPrice: Infinity,
  minRating: 0,
  verifiedOnly: false,
  availableOnly: false,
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
const PRICE_PRESETS = [
  { label: "Any Budget", value: Infinity },
  { label: "Under ₹5K", value: 5000 },
  { label: "Under ₹15K", value: 15000 },
  { label: "Under ₹30K", value: 30000 },
  { label: "Under ₹50K", value: 50000 },
];
const RATING_PRESETS = [
  { label: "Any Rating", value: 0 },
  { label: "4+ Stars", value: 4 },
  { label: "4.5+ Stars", value: 4.5 },
  { label: "5 Stars only", value: 5 },
];

function isDefault(filters: DiscoveryFilters) {
  return (
    !filters.category &&
    !filters.platform &&
    !filters.location &&
    filters.minFollowers === 0 &&
    filters.minEngagement === 0 &&
    filters.maxPrice === Infinity &&
    filters.minRating === 0 &&
    !filters.verifiedOnly &&
    !filters.availableOnly
  );
}

export function DiscoveryFilterBar({
  filters,
  onChange,
  categoryOptions,
  platformOptions,
  locationOptions,
}: {
  filters: DiscoveryFilters;
  onChange: (filters: DiscoveryFilters) => void;
  categoryOptions: string[];
  platformOptions: string[];
  locationOptions: string[];
}) {
  function set<K extends keyof DiscoveryFilters>(key: K, value: DiscoveryFilters[K]) {
    onChange({ ...filters, [key]: value });
  }

  return (
    <div className="discovery-filter-bar">
      <CustomSelect
        ariaLabel="Category"
        value={filters.category}
        onChange={(v) => set("category", v)}
        options={[{ label: "All Categories", value: "" }, ...categoryOptions.map((c) => ({ label: c, value: c }))]}
      />
      <CustomSelect
        ariaLabel="Platform"
        value={filters.platform}
        onChange={(v) => set("platform", v)}
        options={[{ label: "All Platforms", value: "" }, ...platformOptions.map((p) => ({ label: p, value: p }))]}
      />
      <CustomSelect
        ariaLabel="Location"
        value={filters.location}
        onChange={(v) => set("location", v)}
        options={[{ label: "All Locations", value: "" }, ...locationOptions.map((l) => ({ label: l, value: l }))]}
      />
      <CustomSelect
        ariaLabel="Minimum followers"
        value={String(filters.minFollowers)}
        onChange={(v) => set("minFollowers", Number(v))}
        options={FOLLOWERS_PRESETS.map((o) => ({ label: o.label, value: String(o.value) }))}
      />
      <CustomSelect
        ariaLabel="Minimum engagement"
        value={String(filters.minEngagement)}
        onChange={(v) => set("minEngagement", Number(v))}
        options={ENGAGEMENT_PRESETS.map((o) => ({ label: o.label, value: String(o.value) }))}
      />
      <CustomSelect
        ariaLabel="Maximum price"
        value={String(filters.maxPrice)}
        onChange={(v) => set("maxPrice", Number(v))}
        options={PRICE_PRESETS.map((o) => ({ label: o.label, value: String(o.value) }))}
      />
      <CustomSelect
        ariaLabel="Minimum rating"
        value={String(filters.minRating)}
        onChange={(v) => set("minRating", Number(v))}
        options={RATING_PRESETS.map((o) => ({ label: o.label, value: String(o.value) }))}
      />

      <div className="filter-bar-divider" />

      <div className="filter-bar-toggles">
        <ThemeCheckbox checked={filters.verifiedOnly} onChange={(v) => set("verifiedOnly", v)} label="Verified" />
        <ThemeCheckbox checked={filters.availableOnly} onChange={(v) => set("availableOnly", v)} label="Available" />
        {!isDefault(filters) && (
          <button type="button" className="filter-clear-link" onClick={() => onChange(DEFAULT_FILTERS)}>
            Clear all
          </button>
        )}
      </div>
    </div>
  );
}
