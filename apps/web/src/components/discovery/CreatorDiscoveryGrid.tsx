"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Icon } from "@/components/icons/Icon";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";
import { FeaturedBadge } from "@/components/ui/FeaturedBadge";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useGlobalSearch } from "@/components/shell/SearchContext";
import { setShortlisted as saveShortlisted } from "@/lib/actions/discovery";
import { payForClientFeature } from "@/lib/actions/features";
import { CompareTray, CompareModal, MAX_COMPARE } from "@/components/discovery/CompareCreators";
import { fmtNumber } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { getRecommendations, MATCH_TIER_LABEL, type BrandPrefs, type DiscoveryCreator, type RecommendedCreator } from "@/lib/discovery-types";
import { DiscoveryFilterBar, countActiveFilters, DEFAULT_FILTERS, SORT_PRESETS, type DiscoveryFilters, type DiscoverySortBy, type DiscoveryTierChip } from "@/components/discovery/DiscoveryFilterBar";
import { countryName, parseLocation } from "@/lib/geo-regions";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import { CAMPAIGN_LANGUAGES } from "@brandgills/shared";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

/** Platforms a creator can connect (social_accounts.platform). */
const CREATOR_PLATFORMS = ["Instagram", "YouTube", "TikTok", "Facebook", "Snapchat", "X", "LinkedIn", "Pinterest"];

/** The base list plus extra values not already in it (case-insensitive), A to Z. */
function mergeSorted(base: readonly string[], extra: string[]): string[] {
  const seen = new Set(base.map((x) => x.toLowerCase()));
  const more = new Set(extra.map((x) => x.trim()).filter((x) => x && !seen.has(x.toLowerCase())));
  return [...base, ...more].sort((a, b) => a.localeCompare(b));
}

type ViewMode = "grid" | "list" | "compact";
type DiscoveryTab = "all" | "recommended" | "trending" | "saved" | "recent";

const AVAILABILITY_TONE: Record<string, string> = {
  Available: "success",
  Busy: "warning",
  "Not Available": "neutral",
};

// Shortlist + recently viewed are saved per brand account (migration 0047);
// the profile page records a view server-side, this list just mirrors it.
const RECENTLY_VIEWED_LIMIT = 20;

const handle = (u: string | null) => `@${(u ?? "").replace(/^@+/, "")}`;
const subLine = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");

function CompareToggle({ active, disabled, onToggle, iconOnly = false }: { active: boolean; disabled: boolean; onToggle: () => void; iconOnly?: boolean }) {
  return (
    <button
      type="button"
      aria-label={active ? "Remove from compare" : "Add to compare"}
      className={`cdc-compare-btn${iconOnly ? " icon" : ""}${active ? " active" : ""}`}
      aria-pressed={active}
      disabled={disabled && !active}
      title={disabled && !active ? `Compare up to ${MAX_COMPARE}` : active ? "Remove from compare" : "Add to compare"}
      onClick={onToggle}
    >
      <Icon name={active ? "check" : "copy"} size={iconOnly ? 13 : 11} />
      {!iconOnly && " Compare"}
    </button>
  );
}

function StartingRate({ price, country }: { price: number | null; country: string | null }) {
  if (!price) return <span>—</span>;
  return <span>{fmtCurrencyLocalized(price, country)}</span>;
}

// Stats, rates and past work are open to every brand; only who the creator is stays locked.
function ViewProfileLink({ creatorId, block = false, onView }: { creatorId: string; block?: boolean; onView: () => void }) {
  return (
    <Link href={`/brand/discovery/${creatorId}`} className={`btn btn-secondary btn-sm${block ? " btn-block" : ""}`} onClick={onView}>
      <Icon name="eye" size={13} /> View Profile
    </Link>
  );
}

const offerHref = (c: DiscoveryCreator) => `/brand/collaborations/new?${c.unlocked ? `creator=${c.username ?? ""}` : `to=${c.id}`}`;

function ShortlistButton({ active, onToggle }: { active: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`btn btn-secondary btn-sm${active ? " shortlisted" : ""}`} onClick={onToggle}>
      <Icon name={active ? "check" : "star"} size={13} /> {active ? "Shortlisted" : "Shortlist"}
    </button>
  );
}

function ShortlistIconButton({ active, onToggle }: { active: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={`cdc-shortlist-btn${active ? " active" : ""}`}
      aria-label={active ? "Remove from saved creators" : "Save creator"}
      onClick={onToggle}
    >
      <Icon name="star" size={14} />
    </button>
  );
}

function RecommendedCard({
  c,
  country,
  shortlisted,
  onToggleShortlist,
  onView,
}: {
  c: RecommendedCreator;
  country: string | null;
  shortlisted: boolean;
  onToggleShortlist: () => void;
  onView: () => void;
}) {
  return (
    <div className={`ai-recommend-card tier-${c.tier}`}>
      <div className="ai-tier-badge">
        <Icon name="star" size={10} /> {MATCH_TIER_LABEL[c.tier]}
      </div>
      <div className={`avatar sz-44 disco-avatar${c.verified ? " verified" : ""}`}>
        {c.avatar_url ? <Image src={c.avatar_url} alt="" fill sizes="44px" /> : <Icon name="creators" size={20} />}
      </div>
      <div className="cdc-name">
        {c.name_locked && <Icon name="lock" size={11} className="name-lock" />}
        {c.full_name || "Creator"}
        {c.verified && <VerifiedBadge size={15} title="Verified creator" />}
        {c.featured && <FeaturedBadge />}
      </div>
      <div className="cdc-sub">
        {subLine(c.categories[0] || c.primaryPlatform, c.location) || "—"}
      </div>
      <div className="match-badge">
        <Icon name="ai" size={12} />
        {c.matchScore}% Match — {c.reason}
      </div>
      <div className="cdc-stats">
        <div>
          <span>Followers</span>
          <b>{fmtNumber(c.followers)}</b>
        </div>
        <div>
          <span>Engmt.</span>
          <b className="text-success">{c.engagement}%</b>
        </div>
        <div>
          <span>From</span>
          <b>
            <StartingRate price={c.price_from} country={country} />
          </b>
        </div>
      </div>
      <div className="cdc-actions">
        <ShortlistButton active={shortlisted} onToggle={onToggleShortlist} />
        <ViewProfileLink creatorId={c.id} onView={onView} />
      </div>
    </div>
  );
}

export function CreatorDiscoveryGrid({
  creators,
  country,
  initialShortlist = [],
  initialRecent = [],
  trending = {},
  prefs = null,
  niches = [],
  tierChips,
}: {
  creators: DiscoveryCreator[];
  /** Admin → Influencer Tiers, as the quick follower filters. */
  tierChips?: DiscoveryTierChip[];
  /** Admin's niche list (Admin → Niches) for the Category filter. */
  niches?: string[];
  country: string | null;
  initialShortlist?: string[];
  initialRecent?: string[];
  trending?: Record<string, number>;
  prefs?: BrandPrefs | null;
}) {
  const [tab, setTab] = useState<DiscoveryTab>("all");
  const [view, setView] = useState<ViewMode>("grid");
  const { query: search, setQuery: setSearch } = useGlobalSearch();
  const [draftFilters, setDraftFilters] = useState<DiscoveryFilters>(DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<DiscoveryFilters>(DEFAULT_FILTERS);
  const [refreshSeed, setRefreshSeed] = useState(0);
  const [shortlisted, setShortlisted] = useState<Set<string>>(() => new Set(initialShortlist));
  const [recentIds, setRecentIds] = useState<string[]>(initialRecent);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);

  function recordView(creatorId: string) {
    setRecentIds((prev) => [creatorId, ...prev.filter((id) => id !== creatorId)].slice(0, RECENTLY_VIEWED_LIMIT));
  }

  function toggleShortlist(creatorId: string) {
    const on = !shortlisted.has(creatorId);
    const apply = (add: boolean) =>
      setShortlisted((prev) => {
        const next = new Set(prev);
        if (add) next.add(creatorId);
        else next.delete(creatorId);
        return next;
      });
    apply(on);
    saveShortlisted(creatorId, on).then((r) => {
      if (r?.error) apply(!on);
    });
  }

  function toggleCompare(creatorId: string) {
    setCompareIds((prev) => (prev.includes(creatorId) ? prev.filter((id) => id !== creatorId) : prev.length >= MAX_COMPARE ? prev : [...prev, creatorId]));
  }

  function applyFilters() {
    setAppliedFilters(draftFilters);
  }
  function clearFilters() {
    setDraftFilters(DEFAULT_FILTERS);
    setAppliedFilters(DEFAULT_FILTERS);
  }
  function quickToggle(patch: Partial<DiscoveryFilters>) {
    setDraftFilters((d) => ({ ...d, ...patch }));
    setAppliedFilters((a) => ({ ...a, ...patch }));
  }

  // Every filter lists the full set (admin niches, all platforms, languages, countries),
  // plus anything creators typed that isn't in those lists.
  const categoryOptions = useMemo(() => mergeSorted(niches, creators.flatMap((c) => c.categories)), [creators, niches]);
  const platformOptions = useMemo(() => mergeSorted(CREATOR_PLATFORMS, creators.flatMap((c) => c.platforms)), [creators]);
  const languageOptions = useMemo(() => mergeSorted(CAMPAIGN_LANGUAGES, creators.flatMap((c) => c.languages)), [creators]);
  const regionById = useMemo(() => new Map(creators.map((c) => [c.id, parseLocation(c.location)])), [creators]);
  const regions = useMemo(() => Array.from(regionById.values()), [regionById]);
  const nationalityOptions = useMemo(() => {
    const known = new Set(COUNTRY_OPTIONS.map((c) => c.code));
    const extra = Array.from(new Set(creators.map((c) => c.nationality).filter((n): n is string => !!n && !known.has(n))));
    return [...COUNTRY_OPTIONS.map((c) => ({ value: c.code, label: c.label })), ...extra.map((code) => ({ value: code, label: countryName(code) || code }))].sort((a, b) =>
      a.label.localeCompare(b.label),
    );
  }, [creators]);
  const verifiedCount = useMemo(() => creators.filter((c) => c.verified).length, [creators]);

  // Recommendations are a separate curated rail — not affected by the
  // manual filters/search below, same as most discovery products.
  const recommended = useMemo(() => getRecommendations(creators, prefs, 4, refreshSeed), [creators, prefs, refreshSeed]);

  const savedCreators = useMemo(() => creators.filter((c) => shortlisted.has(c.id)), [creators, shortlisted]);
  const activeFilterCount = countActiveFilters(appliedFilters);
  const compareCreators = useMemo(() => compareIds.map((id) => creators.find((c) => c.id === id)).filter((c): c is DiscoveryCreator => !!c), [creators, compareIds]);
  // Trending: creators many brands opened recently or that were just hired.
  // Before any activity exists, fall back to the strongest engagement reach.
  const trendingCreators = useMemo(() => {
    const scored = creators.filter((c) => (trending[c.id] ?? 0) > 0).sort((a, b) => (trending[b.id] ?? 0) - (trending[a.id] ?? 0));
    if (scored.length >= 4) return scored.slice(0, 12);
    const rest = creators
      .filter((c) => !scored.includes(c))
      .sort((a, b) => b.followers * b.engagement - a.followers * a.engagement)
      .slice(0, 12 - scored.length);
    return [...scored, ...rest];
  }, [creators, trending]);
  const recentCreators = useMemo(
    () => recentIds.map((id) => creators.find((c) => c.id === id)).filter((c): c is DiscoveryCreator => !!c),
    [creators, recentIds],
  );

  const filtered = creators.filter((c) => {
    if (appliedFilters.category && !c.categories.includes(appliedFilters.category)) return false;
    if (appliedFilters.platform && !c.platforms.includes(appliedFilters.platform)) return false;
    const loc = appliedFilters.location;
    if (loc.country) {
      const r = regionById.get(c.id);
      if (!r || r.country !== loc.country) return false;
      if (loc.state && r.state !== loc.state) return false;
      if (loc.city && r.city !== loc.city) return false;
    }
    if (appliedFilters.language && !c.languages.includes(appliedFilters.language)) return false;
    if (appliedFilters.nationality && c.nationality !== appliedFilters.nationality) return false;
    if (c.followers < appliedFilters.minFollowers) return false;
    if (appliedFilters.maxFollowers !== Infinity && c.followers > appliedFilters.maxFollowers) return false;
    if (c.engagement < appliedFilters.minEngagement) return false;
    if ((c.price_from ?? 0) > appliedFilters.maxPrice) return false;
    if (appliedFilters.minRating > 0 && c.rating < appliedFilters.minRating) return false;
    if (appliedFilters.verifiedOnly && !c.verified) return false;
    if (appliedFilters.availableOnly && c.availability !== "Available") return false;
    if (search) {
      const haystack = `${c.full_name ?? ""} ${c.location ?? ""} ${c.categories.join(" ")}`.toLowerCase();
      if (!haystack.includes(search.toLowerCase())) return false;
    }
    return true;
  });

  const sorted = filtered.slice().sort((a, b) => {
    switch (appliedFilters.sortBy) {
      case "followers_desc":
        return b.followers - a.followers;
      case "engagement_desc":
        return b.engagement - a.engagement;
      case "rating_desc":
        return b.rating - a.rating;
      case "price_asc":
        return (a.price_from ?? Infinity) - (b.price_from ?? Infinity);
      default:
        return 0;
    }
  });

  function renderCreatorList(list: DiscoveryCreator[], emptyTitle: string, emptyDesc: string) {
    if (list.length === 0) {
      return (
        <div className="empty-state">
          <div className="es-icon">
            <Icon name="discovery" size={26} />
          </div>
          <h3>{emptyTitle}</h3>
          <p>{emptyDesc}</p>
        </div>
      );
    }

    if (view === "grid") {
      return (
        <div className="grid grid-4 gap-16">
          {list.map((c) => (
            <div className="creator-disco-card" key={c.id}>
              <ShortlistIconButton active={shortlisted.has(c.id)} onToggle={() => toggleShortlist(c.id)} />
              <CompareToggle iconOnly active={compareIds.includes(c.id)} disabled={compareIds.length >= MAX_COMPARE} onToggle={() => toggleCompare(c.id)} />
              <div className="cdc-head">
                <div className={`avatar sz-64 disco-avatar${c.verified ? " verified" : ""}`}>
                  {c.avatar_url ? <Image src={c.avatar_url} alt="" fill sizes="64px" /> : <Icon name="creators" size={28} />}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div className="cdc-name">
                    {c.name_locked && <Icon name="lock" size={11} className="name-lock" />}
                    {c.full_name || "Creator"}
                    {c.verified && <VerifiedBadge size={15} title="Verified creator" />}
                    {c.featured && <FeaturedBadge />}
                  </div>
                  <div className="cdc-handle">{c.unlocked ? handle(c.username) : "@••••••••"}</div>
                  <div className="cdc-sub">
                    {subLine(c.primaryPlatform, c.location) || "—"}
                  </div>
                </div>
              </div>
              <div className="cdc-tags">
                {(trending[c.id] ?? 0) > 0 && (
                  <span className="cdc-trend">
                    <Icon name="trendUp" size={11} /> Trending
                  </span>
                )}
                {c.categories[0] && <span className="badge badge-neutral">{c.categories[0]}</span>}
                <span className={`badge badge-${AVAILABILITY_TONE[c.availability] ?? "neutral"}`}>{c.availability}</span>
              </div>
              <div className="cdc-stats cdc-stats-3">
                <div>
                  <span>Followers</span>
                  <b>{fmtNumber(c.followers)}</b>
                </div>
                <div>
                  <span>Engagement</span>
                  <b className="text-success">{c.engagement}%</b>
                </div>
                <div>
                  <span>Rating</span>
                  <b>{c.ratingCount > 0 ? `${c.rating} ★` : "—"}</b>
                </div>
              </div>
              <div className="cdc-footer">
                <div>
                  <span className="cdc-rate-label">Starting Rate</span>
                  <div className="cdc-rate">
                    <StartingRate price={c.price_from} country={country} />
                  </div>
                </div>
                <div className="cdc-actions">
                  <ViewProfileLink creatorId={c.id} onView={() => recordView(c.id)} />
                  <Link href={offerHref(c)} className="btn btn-gold btn-sm">
                    <Icon name="send" size={13} /> Send Offer
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (view === "list") {
      return (
        <div className="table-wrap">
          <table className="dtable">
            <thead>
              <tr>
                <th>Creator</th>
                <th>Primary Platform</th>
                <th>Location</th>
                <th>Followers</th>
                <th>Engagement</th>
                <th>Starting Rate</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div className="flex items-center gap-10">
                      <div className={`avatar sz-36 disco-avatar${c.verified ? " verified" : ""}`}>
                        {c.avatar_url ? <Image src={c.avatar_url} alt="" fill sizes="36px" /> : <Icon name="creators" size={16} />}
                      </div>
                      <div>
                        <div className="fw-600">
                          {c.name_locked && <Icon name="lock" size={11} className="name-lock" />}
                          {c.full_name || "Creator"}
                          {c.verified && <VerifiedBadge size={13} title="Verified creator" />}
                          {c.featured && <FeaturedBadge />}
                        </div>
                        <div className="cdc-handle sm">{c.unlocked ? handle(c.username) : "@••••••••"}</div>
                      </div>
                    </div>
                  </td>
                  <td>{c.primaryPlatform || "—"}</td>
                  <td>{c.location || "—"}</td>
                  <td>{fmtNumber(c.followers)}</td>
                  <td className="text-success">{c.engagement}%</td>
                  <td>
                    <StartingRate price={c.price_from} country={country} />
                  </td>
                  <td>
                    <div className="cdc-actions">
                      <CompareToggle active={compareIds.includes(c.id)} disabled={compareIds.length >= MAX_COMPARE} onToggle={() => toggleCompare(c.id)} />
                      <ViewProfileLink creatorId={c.id} onView={() => recordView(c.id)} />
                      <Link href={offerHref(c)} className="btn btn-gold btn-sm">
                        Send Offer
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    return (
      <div className="grid grid-4 gap-16">
        {list.map((c) => (
          <div className="creator-disco-compact" key={c.id}>
            <div className={`avatar sz-64 disco-avatar${c.verified ? " verified" : ""}`}>
              {c.avatar_url ? <Image src={c.avatar_url} alt="" fill sizes="64px" /> : <Icon name="creators" size={28} />}
            </div>
            <div className="cdc-name">
              {c.name_locked && <Icon name="lock" size={11} className="name-lock" />}
              {c.full_name || "Creator"}
              {c.verified && <VerifiedBadge size={13} title="Verified creator" />}
              {c.featured && <FeaturedBadge />}
            </div>
            <div className="cdc-sub">
              {subLine(c.primaryPlatform, c.location) || "—"}
            </div>
            <div className="cdc-rate">
              <StartingRate price={c.price_from} country={country} />
            </div>
            <ViewProfileLink creatorId={c.id} block onView={() => recordView(c.id)} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div>
      <div className="fx-bar fx-inline mb-16">
        <div className="fx-bar-row">
          <label className="fx-search">
            <Icon name="search" size={16} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search creators by name, niche, location or keywords…" aria-label="Search creators" />
            <FieldSuggest kind="creator_search" />
            {search && (
              <button type="button" onClick={() => setSearch("")} aria-label="Clear search">
                <Icon name="close" size={12} />
              </button>
            )}
          </label>
          {tab === "all" && (
            <div className="fx-sort">
              <Icon name="filter" size={13} />
              <CustomSelect
                ariaLabel="Sort by"
                value={appliedFilters.sortBy}
                onChange={(v) => quickToggle({ sortBy: v as DiscoverySortBy })}
                options={SORT_PRESETS.map((o) => ({ label: o.label, value: o.value }))}
              />
            </div>
          )}
          {tab === "all" && (
            <button type="button" className={`fx-filter-btn${filtersOpen ? " open" : ""}`} onClick={() => setFiltersOpen((o) => !o)} aria-expanded={filtersOpen}>
              <Icon name="filter" size={13} /> Filters
              {activeFilterCount > 0 && <span>{activeFilterCount}</span>}
            </button>
          )}
          {tab !== "recommended" && (
            <div className="fx-view" role="group" aria-label="View">
              <button type="button" className={view === "grid" ? "active" : ""} onClick={() => setView("grid")} aria-label="Grid view" title="Grid">
                <Icon name="grid" size={15} />
              </button>
              <button type="button" className={view === "list" ? "active" : ""} onClick={() => setView("list")} aria-label="List view" title="Columns / List">
                <Icon name="list" size={15} />
              </button>
              <button type="button" className={view === "compact" ? "active" : ""} onClick={() => setView("compact")} aria-label="Compact view" title="Compact">
                <Icon name="users" size={15} />
              </button>
            </div>
          )}
        </div>
        <div className="fx-bar-row wrap disco-fx-tabs">
          <div className="fx-tabs" role="tablist">
            {(
              [
                ["all", "All Creators", creators.length],
                ["recommended", "AI Recommended", null],
                ["trending", "Trending", null],
                ["saved", "Saved", savedCreators.length],
                ["recent", "Recently Viewed", recentCreators.length],
              ] as [DiscoveryTab, string, number | null][]
            ).map(([key, label, n]) => (
              <button type="button" role="tab" aria-selected={tab === key} key={key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>
                {key === "recommended" && <Icon name="ai" size={13} />}
                {key === "trending" && <Icon name="trendUp" size={13} />}
                {label}
                {n != null && <span>{n}</span>}
              </button>
            ))}
          </div>
          <span className="disco-fx-count">
            <Icon name="checkCircle" size={13} /> {fmtNumber(verifiedCount)} verified creators
          </span>
        </div>
      </div>

      {tab === "all" && (
        <DiscoveryFilterBar
          expanded={filtersOpen}
          onApplied={() => setFiltersOpen(false)}
          draft={draftFilters}
          applied={appliedFilters}
          onDraftChange={setDraftFilters}
          onApply={applyFilters}
          onClear={clearFilters}
          onQuickToggle={quickToggle}
          categoryOptions={categoryOptions}
          platformOptions={platformOptions}
          regions={regions}
          languageOptions={languageOptions}
          nationalityOptions={nationalityOptions}
          country={country}
          tierChips={tierChips}
        />
      )}

      <div className="discovery-main">
        {tab === "all" && renderCreatorList(sorted, "No creators match these filters", "Try clearing the search or filters above.")}

        {tab === "recommended" && (
          <div className="ai-recommend-section">
            <div className="ai-glow" aria-hidden="true" />
            <div className="disco-section-head">
              <div>
                <h3>
                  <Icon name="ai" size={16} /> AI Recommended for You
                </h3>
                <p className="disco-section-sub">{prefs?.campaignCount ? `Scored against your ${prefs.campaignCount} campaign${prefs.campaignCount === 1 ? "" : "s"} — niche, platforms, location and budget.` : "Post a campaign to personalise these — until then they're ranked on engagement, rating and verification."}</p>
              </div>
              <button type="button" className="ai-refresh-btn" onClick={() => setRefreshSeed((s) => s + 1)}>
                <Icon name="refresh" size={13} /> Refresh
              </button>
            </div>
            {recommended.length === 0 ? (
              <div className="empty-state">
                <div className="es-icon">
                  <Icon name="discovery" size={26} />
                </div>
                <h3>No recommendations yet</h3>
                <p>Post a campaign so we can learn your preferences.</p>
              </div>
            ) : (
              <div className="grid grid-4 gap-16">
                {recommended.map((c) => (
                  <RecommendedCard
                    key={c.id}
                    c={c}
                    country={country}
                    shortlisted={shortlisted.has(c.id)}
                    onToggleShortlist={() => toggleShortlist(c.id)}
                    onView={() => recordView(c.id)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "trending" && (
          <>
            <p className="disco-section-sub mb-16">Creators brands are viewing and hiring the most in the last 14 days.</p>
            {renderCreatorList(trendingCreators, "Nothing trending yet", "As brands view and hire creators, the most in-demand ones show up here.")}
          </>
        )}

        {tab === "saved" &&
          renderCreatorList(savedCreators, "No saved creators yet", "Tap the star on any creator card to save them here for later.")}

        {tab === "recent" &&
          renderCreatorList(recentCreators, "No profiles viewed yet", "Creators you open a full profile for will show up here.")}
      </div>

      <CompareTray
        creators={compareCreators}
        onRemove={toggleCompare}
        onClear={() => setCompareIds([])}
        onOpen={async () => {
          // Access Control → "Compare creators" (free / credits per use / off).
          setCompareError(null);
          const res = await payForClientFeature("brand.discovery_compare");
          if (res.ok) setCompareOpen(true);
          else setCompareError(res.error);
        }}
      />
      {compareError && <div className="auth-error cmp-error">{compareError}</div>}
      {compareOpen && compareCreators.length > 1 && <CompareModal creators={compareCreators} country={country} onClose={() => setCompareOpen(false)} />}
    </div>
  );
}
