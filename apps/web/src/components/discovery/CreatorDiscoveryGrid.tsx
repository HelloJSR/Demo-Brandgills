"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import Image from "next/image";
import { Icon } from "@/components/icons/Icon";
import { unlockCreator } from "@/lib/actions/discovery";
import { initialsOf, fmtNumber } from "@/lib/format";
import { getMockRecommendations, MATCH_TIER_LABEL, type DiscoveryCreator, type RecommendedCreator } from "@/lib/discovery-types";
import { DiscoveryFilterBar, DEFAULT_FILTERS, type DiscoveryFilters } from "@/components/discovery/DiscoveryFilterBar";

type ViewMode = "grid" | "list" | "compact";

function StartingRate({ price, symbol }: { price: number | null; symbol: string }) {
  if (!price) return <span>—</span>;
  return (
    <span>
      {symbol.trim()} {price.toLocaleString()}
    </span>
  );
}

function UnlockButton({ creatorId, size = "", block = false }: { creatorId: string; size?: string; block?: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div style={{ position: "relative" }}>
      <button
        type="button"
        className={`btn btn-secondary ${size}${block ? " btn-block" : ""}`}
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await unlockCreator(creatorId);
            if (result?.error) setError(result.error);
          })
        }
      >
        <Icon name="lock" size={13} /> Unlock (5 Cr)
      </button>
      {error && <div className="unlock-error">{error}</div>}
    </div>
  );
}

function ShortlistButton() {
  const [shortlisted, setShortlisted] = useState(false);
  return (
    <button type="button" className={`btn btn-secondary btn-sm${shortlisted ? " shortlisted" : ""}`} onClick={() => setShortlisted((v) => !v)}>
      <Icon name={shortlisted ? "check" : "star"} size={13} /> {shortlisted ? "Shortlisted" : "Shortlist"}
    </button>
  );
}

function RecommendedCard({ c, currencySymbol }: { c: RecommendedCreator; currencySymbol: string }) {
  return (
    <div className={`ai-recommend-card tier-${c.tier}`}>
      <div className="ai-tier-badge">
        <Icon name="star" size={10} /> {MATCH_TIER_LABEL[c.tier]}
      </div>
      <div className={`avatar sz-44 disco-avatar${c.verified ? " verified" : ""}`}>
        {c.avatar_url ? <Image src={c.avatar_url} alt="" fill sizes="44px" /> : initialsOf(c.full_name || "Creator")}
      </div>
      <div className="cdc-name">
        {c.full_name || "Creator"}
        {c.verified && <Icon name="checkCircle" size={14} />}
      </div>
      <div className="cdc-sub">
        {c.categories[0] || c.primaryPlatform || "—"} · {c.location || "—"}
      </div>
      <div className="match-badge">
        <Icon name="ai" size={12} />
        {c.matchScore}% Match — strong audience &amp; budget fit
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
            <StartingRate price={c.price_from} symbol={currencySymbol} />
          </b>
        </div>
      </div>
      <div className="cdc-actions">
        <ShortlistButton />
        {c.unlocked ? (
          <Link prefetch={false} href={`/brand/discovery/${c.id}`} className="btn btn-black btn-sm">
            View Profile
          </Link>
        ) : (
          <UnlockButton creatorId={c.id} size="btn-sm" />
        )}
      </div>
    </div>
  );
}

export function CreatorDiscoveryGrid({ creators, currencySymbol }: { creators: DiscoveryCreator[]; currencySymbol: string }) {
  const [view, setView] = useState<ViewMode>("grid");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<DiscoveryFilters>(DEFAULT_FILTERS);
  const [refreshSeed, setRefreshSeed] = useState(0);

  const categoryOptions = useMemo(() => Array.from(new Set(creators.flatMap((c) => c.categories))).sort(), [creators]);
  const platformOptions = useMemo(() => Array.from(new Set(creators.flatMap((c) => c.platforms))).sort(), [creators]);
  const locationOptions = useMemo(
    () => Array.from(new Set(creators.map((c) => c.location).filter(Boolean))).sort() as string[],
    [creators],
  );

  // Recommendations are a separate curated rail — not affected by the
  // manual filters/search below, same as most discovery products.
  const recommended = useMemo(() => getMockRecommendations(creators, 4, refreshSeed), [creators, refreshSeed]);

  const filtered = creators.filter((c) => {
    if (filters.category && !c.categories.includes(filters.category)) return false;
    if (filters.platform && !c.platforms.includes(filters.platform)) return false;
    if (filters.location && c.location !== filters.location) return false;
    if (c.followers < filters.minFollowers) return false;
    if (c.engagement < filters.minEngagement) return false;
    if ((c.price_from ?? 0) > filters.maxPrice) return false;
    if (filters.minRating > 0 && c.rating < filters.minRating) return false;
    if (filters.verifiedOnly && !c.verified) return false;
    if (filters.availableOnly && c.availability !== "Available") return false;
    if (search) {
      const haystack = `${c.full_name ?? ""} ${c.location ?? ""} ${c.categories.join(" ")}`.toLowerCase();
      if (!haystack.includes(search.toLowerCase())) return false;
    }
    return true;
  });

  return (
    <div>
      <div className="discovery-toolbar">
        <div className="topbar-search discovery-search">
          <Icon name="search" size={16} />
          <input
            type="text"
            placeholder="Search creators by niche, location, or keywords…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="view-toggle">
          <button type="button" className={view === "grid" ? "active" : ""} onClick={() => setView("grid")}>
            Grid
          </button>
          <button type="button" className={view === "list" ? "active" : ""} onClick={() => setView("list")}>
            Columns / List
          </button>
          <button type="button" className={view === "compact" ? "active" : ""} onClick={() => setView("compact")}>
            Compact
          </button>
        </div>
      </div>
      <DiscoveryFilterBar
        filters={filters}
        onChange={setFilters}
        categoryOptions={categoryOptions}
        platformOptions={platformOptions}
        locationOptions={locationOptions}
      />

      <div className="discovery-main">
        {recommended.length > 0 && (
          <div className="ai-recommend-section">
            <div className="ai-glow" aria-hidden="true" />
            <div className="disco-section-head">
              <div>
                <h3>
                  <Icon name="ai" size={16} /> AI Recommended for You
                </h3>
                <p className="disco-section-sub">Based on your brand preferences, past campaigns and performance insights.</p>
              </div>
              <button type="button" className="ai-refresh-btn" onClick={() => setRefreshSeed((s) => s + 1)}>
                <Icon name="refresh" size={13} /> Refresh
              </button>
            </div>
            <div className="grid grid-4 gap-16">
              {recommended.map((c) => (
                <RecommendedCard key={c.id} c={c} currencySymbol={currencySymbol} />
              ))}
            </div>
          </div>
        )}

        <div className="disco-section-head">
          <h3>All Creators</h3>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <div className="es-icon">
              <Icon name="discovery" size={26} />
            </div>
            <h3>No creators match these filters</h3>
            <p>Try clearing the search or filters above.</p>
          </div>
        ) : view === "grid" ? (
          <div className="grid grid-4 gap-16">
            {filtered.map((c) => (
              <div className="creator-disco-card" key={c.id}>
                <div className="cdc-head">
                  <div className={`avatar sz-64 disco-avatar${c.verified ? " verified" : ""}`}>
                    {c.avatar_url ? <Image src={c.avatar_url} alt="" fill sizes="64px" /> : initialsOf(c.full_name || "Creator")}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div className="cdc-name">
                      {c.full_name || "Creator"}
                      {c.verified && <Icon name="checkCircle" size={14} />}
                    </div>
                    <div className="cdc-handle">{c.unlocked ? `@${c.username}` : "•••••••• (Unlock Handle)"}</div>
                    <div className="cdc-sub">
                      {c.primaryPlatform || "—"} · {c.location || "—"}
                    </div>
                  </div>
                </div>
                <div className="cdc-stats">
                  <div>
                    <span>Total Followers</span>
                    <b>{fmtNumber(c.followers)}</b>
                  </div>
                  <div>
                    <span>Engagement Rate</span>
                    <b className="text-success">{c.engagement}%</b>
                  </div>
                </div>
                <div className="cdc-footer">
                  <div>
                    <span className="cdc-rate-label">Starting Rate</span>
                    <div className="cdc-rate">
                      <StartingRate price={c.price_from} symbol={currencySymbol} />
                    </div>
                  </div>
                  <div className="cdc-actions">
                    {c.unlocked ? (
                      <Link prefetch={false} href={`/brand/discovery/${c.id}`} className="btn btn-success btn-sm">
                        <Icon name="eye" size={13} /> Profile
                      </Link>
                    ) : (
                      <UnlockButton creatorId={c.id} size="btn-sm" />
                    )}
                    <Link prefetch={false} href={`/brand/collaborations/new${c.unlocked ? `?creator=${c.username}` : ""}`} className="btn btn-gold btn-sm">
                      <Icon name="send" size={13} /> Send Offer
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : view === "list" ? (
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
                {filtered.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div className="flex items-center gap-10">
                        <div className={`avatar sz-36 disco-avatar${c.verified ? " verified" : ""}`}>{initialsOf(c.full_name || "Creator")}</div>
                        <div>
                          <div className="fw-600">
                            {c.full_name || "Creator"}
                            {c.verified && <Icon name="checkCircle" size={12} />}
                          </div>
                          <div className="cdc-handle sm">{c.unlocked ? `@${c.username}` : "(Locked)"}</div>
                        </div>
                      </div>
                    </td>
                    <td>{c.primaryPlatform || "—"}</td>
                    <td>{c.location || "—"}</td>
                    <td>{fmtNumber(c.followers)}</td>
                    <td className="text-success">{c.engagement}%</td>
                    <td>
                      <StartingRate price={c.price_from} symbol={currencySymbol} />
                    </td>
                    <td>
                      <div className="cdc-actions">
                        {c.unlocked ? (
                          <Link prefetch={false} href={`/brand/discovery/${c.id}`} className="btn btn-success btn-sm">
                            View Full Profile
                          </Link>
                        ) : (
                          <UnlockButton creatorId={c.id} size="btn-sm" />
                        )}
                        <Link prefetch={false} href={`/brand/collaborations/new${c.unlocked ? `?creator=${c.username}` : ""}`} className="btn btn-gold btn-sm">
                          Send Offer
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-4 gap-16">
            {filtered.map((c) => (
              <div className="creator-disco-compact" key={c.id}>
                <div className={`avatar sz-64 disco-avatar${c.verified ? " verified" : ""}`}>{initialsOf(c.full_name || "Creator")}</div>
                <div className="cdc-name">
                  {c.full_name || "Creator"}
                  {c.verified && <Icon name="checkCircle" size={12} />}
                </div>
                <div className="cdc-sub">
                  {c.primaryPlatform || "—"} · {c.location || "—"}
                </div>
                <div className="cdc-rate">
                  <StartingRate price={c.price_from} symbol={currencySymbol} />
                </div>
                {c.unlocked ? (
                  <Link prefetch={false} href={`/brand/discovery/${c.id}`} className="btn btn-success btn-sm btn-block">
                    Full Profile
                  </Link>
                ) : (
                  <UnlockButton creatorId={c.id} size="btn-sm" block />
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
