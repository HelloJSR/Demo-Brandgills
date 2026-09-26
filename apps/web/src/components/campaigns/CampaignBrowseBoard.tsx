"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { PlatformBadgesRow } from "@/components/campaigns/PlatformBadgesRow";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useGlobalSearch } from "@/components/shell/SearchContext";
import { initialsOf, fmtDate, fmtDateRange } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { COLLAB_STAGE_LABEL, CAMPAIGN_TYPE_META } from "@brandgills/shared";
import type { CampaignBoardItem, CampaignBoardStatus } from "@/lib/creator-campaigns-data";
import { mockMatchScore } from "@/lib/campaign-match";
import { UnlockButton } from "@/components/access/UnlockButton";
import { unlockCampaignBrand } from "@/lib/actions/access";

const TABS: { key: "all" | CampaignBoardStatus; label: string }[] = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "open", label: "Open to Apply" },
  { key: "completed", label: "Completed" },
];

export function StatusBadge({ status, stage }: { status: CampaignBoardStatus; stage: string | null }) {
  if (status === "open") return <span className="badge badge-gold">Open to Apply</span>;
  if (status === "applied") return <span className="badge badge-info">Applied</span>;
  if (status === "rejected") return <span className="badge badge-neutral">Not Selected</span>;
  if (status === "completed") return <span className="badge badge-success">Completed</span>;
  return <span className="badge badge-warning">{stage ? COLLAB_STAGE_LABEL[stage as keyof typeof COLLAB_STAGE_LABEL] : "Active"}</span>;
}

function CampaignCard({ item, country }: { item: CampaignBoardItem; country: string | null }) {
  const c = item.campaign;
  const payoutPerCreator = c.budget ? Math.round(Number(c.budget) / Math.max(1, c.creator_slots)) : null;
  const match = mockMatchScore(c.id, Number(c.budget ?? 0));

  return (
    <div className="camp-card">
      <div className="camp-card-media" style={c.cover_url ? { backgroundImage: `url('${c.cover_url}')` } : undefined}>
        {!c.cover_url && (
          <span className="camp-media-fallback">
            <span className="camp-media-fallback-badge">{item.brandLocked ? <Icon name="lock" size={18} /> : initialsOf(item.brandName)}</span>
          </span>
        )}
        <div className="camp-media-top">
          {c.category && <span className="camp-media-tag">{c.category}</span>}
          <StatusBadge status={item.status} stage={item.collabStage} />
        </div>
      </div>

      <div className="camp-card-body">
        <div className="camp-card-toprow">
          <div className="camp-card-toprow-text">
            <div className={`camp-brand-name${item.brandLocked ? " locked" : ""}`}>
              {item.brandLocked && <Icon name="lock" size={11} />} {item.brandName}
            </div>
            <div className="camp-title">{c.title}</div>
          </div>
          <span className="badge badge-gold-outline camp-match-badge">
            <Icon name="ai" size={10} /> {match}%
          </span>
        </div>

        <span className="badge badge-neutral camp-type-badge">{CAMPAIGN_TYPE_META[c.campaign_type]?.label ?? c.campaign_type}</span>

        {c.platforms.length > 0 && (
          <div className="camp-platforms">
            <PlatformBadgesRow platforms={c.platforms} />
          </div>
        )}

        <div className="camp-quickrow">
          <div>
            <span>Budget</span>
            <b>{fmtCurrencyLocalized(payoutPerCreator, country)} / creator</b>
          </div>
          <div>
            <span>Timeline</span>
            <b title={`${c.start_date ? fmtDate(c.start_date) : "TBD"} – ${c.application_deadline ? fmtDate(c.application_deadline) : "TBD"}`}>
              {fmtDateRange(c.start_date, c.application_deadline)}
            </b>
          </div>
        </div>

        <div className="camp-card-footer">
          <span className="text-muted text-xs">
            {item.applicantCount} applicant{item.applicantCount === 1 ? "" : "s"}
          </span>
          <div className="camp-card-actions">
            <Link href={`/creator/campaigns/${c.id}`} className="btn btn-secondary btn-sm">
              View
            </Link>
            {item.status === "open" &&
              (item.brandLocked ? (
                <UnlockButton action={unlockCampaignBrand.bind(null, c.id)} credits={item.brandUnlockCost} label="Unlock to apply" what="the brand behind this collaboration" />
              ) : (
                <Link href={`/creator/campaigns/${c.id}/apply`} className="btn btn-gold btn-sm">
                  Apply Now
                </Link>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const SORT_OPTIONS = [
  { label: "Newest First", value: "newest" },
  { label: "Budget: High to Low", value: "budget_high" },
  { label: "Deadline: Soonest", value: "deadline_soon" },
];

export function CampaignBrowseBoard({ items, country }: { items: CampaignBoardItem[]; country: string | null }) {
  const { query: search, setQuery: setSearch } = useGlobalSearch();
  const [platform, setPlatform] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("newest");
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("all");

  const platformOptions = useMemo(() => Array.from(new Set(items.flatMap((i) => i.campaign.platforms))).sort(), [items]);
  const categoryOptions = useMemo(
    () => Array.from(new Set(items.map((i) => i.campaign.category).filter((c): c is string => !!c))).sort(),
    [items],
  );

  const filtered = items.filter((i) => {
    if (tab !== "all" && i.status !== tab) return false;
    if (platform && !i.campaign.platforms.includes(platform)) return false;
    if (category && i.campaign.category !== category) return false;
    if (search) {
      const haystack = `${i.campaign.title} ${i.brandName} ${i.campaign.category ?? ""}`.toLowerCase();
      if (!haystack.includes(search.toLowerCase())) return false;
    }
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (sort === "budget_high") return Number(b.campaign.budget ?? 0) - Number(a.campaign.budget ?? 0);
    if (sort === "deadline_soon") {
      const ad = a.campaign.application_deadline ? new Date(a.campaign.application_deadline).getTime() : Infinity;
      const bd = b.campaign.application_deadline ? new Date(b.campaign.application_deadline).getTime() : Infinity;
      return ad - bd;
    }
    return new Date(b.campaign.created_at).getTime() - new Date(a.campaign.created_at).getTime();
  });

  return (
    <div>
      <div className="deliv-toolbar">
        <div className="deliv-filter-tabs">
          {TABS.map((t) => (
            <button type="button" key={t.key} className={tab === t.key ? "active" : ""} onClick={() => setTab(t.key)}>
              {t.label} ({t.key === "all" ? items.length : items.filter((i) => i.status === t.key).length})
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <div className="discovery-search-box">
            <Icon name="search" size={13} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search collaborations, brands or categories…"
              aria-label="Search collaborations"
            />
            {search && (
              <button type="button" className="discovery-search-clear" aria-label="Clear search" onClick={() => setSearch("")}>
                <Icon name="close" size={10} />
              </button>
            )}
          </div>
          <CustomSelect
            ariaLabel="Category"
            value={category}
            onChange={setCategory}
            options={[{ label: "All Categories", value: "" }, ...categoryOptions.map((c) => ({ label: c, value: c }))]}
          />
          <CustomSelect
            ariaLabel="Platform"
            value={platform}
            onChange={setPlatform}
            options={[{ label: "All Platforms", value: "" }, ...platformOptions.map((p) => ({ label: p, value: p }))]}
          />
          <CustomSelect ariaLabel="Sort" value={sort} onChange={setSort} options={SORT_OPTIONS} />
          {(search || platform || category || sort !== "newest") && (
            <button
              type="button"
              className="filter-clear-link"
              onClick={() => {
                setSearch("");
                setPlatform("");
                setCategory("");
                setSort("newest");
              }}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {sorted.length === 0 ? (
        <div className="empty-state">
          <div className="es-icon">
            <Icon name="campaigns" size={26} />
          </div>
          <h3>No collaborations here</h3>
          <p>Try a different tab, or clear your search and filters.</p>
        </div>
      ) : (
        <div className="card-grid-auto">
          {sorted.map((i) => (
            <CampaignCard item={i} country={country} key={i.campaign.id} />
          ))}
        </div>
      )}
    </div>
  );
}
