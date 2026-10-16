"use client";

import type { ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";

// The discover bar of the creator pages (Deliverables, Collaborations): a big
// search box, the page's actions on its right, and a segmented row of tabs whose
// counts sit in small badges. The look comes from the shared "fx-" styles, so
// every list in the app filters the same way.

export interface FilterTab<K extends string> {
  key: K;
  label: string;
  count: number;
}

export function FilterBar<K extends string>({
  search,
  onSearch,
  placeholder,
  ariaLabel,
  actions,
  tabs,
  tab,
  onTab,
}: {
  search: string;
  onSearch: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
  /** Buttons or links shown to the right of the search box. */
  actions?: ReactNode;
  tabs?: FilterTab<K>[];
  tab?: K;
  onTab?: (key: K) => void;
}) {
  return (
    <div className="fx-bar">
      <div className="fx-bar-row">
        <label className="fx-search">
          <Icon name="search" size={16} />
          <input value={search} onChange={(e) => onSearch(e.target.value)} placeholder={placeholder} aria-label={ariaLabel} />
          {search && (
            <button type="button" onClick={() => onSearch("")} aria-label="Clear search">
              <Icon name="close" size={12} />
            </button>
          )}
        </label>
        {actions}
      </div>
      {tabs && onTab && (
        <div className="fx-bar-row wrap">
          <div className="fx-tabs" role="tablist">
            {tabs.map((t) => (
              <button type="button" role="tab" aria-selected={tab === t.key} key={t.key || "all"} className={tab === t.key ? "active" : ""} onClick={() => onTab(t.key)}>
                {t.label} <span>{t.count}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
