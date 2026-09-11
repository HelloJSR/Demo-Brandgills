"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { initialsOf, fmtDate } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { COLLAB_STAGE_LABEL } from "@brandgills/shared";
import type { CampaignBoardItem, CampaignBoardStatus } from "@/lib/creator-campaigns-data";
import { mockMatchScore } from "@/lib/campaign-match";

const TABS: { key: "all" | CampaignBoardStatus; label: string }[] = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "open", label: "Open to Apply" },
  { key: "applied", label: "Applied" },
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
        {!c.cover_url && <span className="camp-media-fallback">{initialsOf(item.brandName)}</span>}
        <div className="camp-media-top">
          {c.category && <span className="camp-media-tag">{c.category}</span>}
          <StatusBadge status={item.status} stage={item.collabStage} />
        </div>
      </div>

      <div className="camp-card-body">
        <div className="camp-card-toprow">
          <div className="camp-card-toprow-text">
            <div className="camp-brand-name">{item.brandName}</div>
            <div className="camp-title">{c.title}</div>
          </div>
          <span className="badge badge-gold-outline camp-match-badge">
            <Icon name="ai" size={10} /> {match}%
          </span>
        </div>

        {c.platforms.length > 0 && (
          <div className="camp-platforms">
            {c.platforms.map((p) => (
              <span className="badge-platform" key={p}>
                {p}
              </span>
            ))}
          </div>
        )}

        <div className="camp-quickrow">
          <div>
            <span>Budget</span>
            <b>{fmtCurrencyLocalized(payoutPerCreator, country)} / creator</b>
          </div>
          <div>
            <span>Timeline</span>
            <b>
              {c.start_date ? fmtDate(c.start_date) : "TBD"} – {c.application_deadline ? fmtDate(c.application_deadline) : "TBD"}
            </b>
          </div>
        </div>

        <div className="camp-card-footer">
          <span className="text-muted text-xs">
            {item.applicantCount} applicant{item.applicantCount === 1 ? "" : "s"}
          </span>
          <div className="camp-card-actions">
            <Link prefetch={false} href={`/creator/campaigns/${c.id}`} className="btn btn-secondary btn-sm">
              View
            </Link>
            {item.status === "open" && (
              <Link prefetch={false} href={`/creator/campaigns/${c.id}/apply`} className="btn btn-gold btn-sm">
                Apply Now
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function CampaignBrowseBoard({ items, country }: { items: CampaignBoardItem[]; country: string | null }) {
  const [search, setSearch] = useState("");
  const [platform, setPlatform] = useState("");
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("all");

  const platformOptions = useMemo(() => Array.from(new Set(items.flatMap((i) => i.campaign.platforms))).sort(), [items]);

  const filtered = items.filter((i) => {
    if (tab !== "all" && i.status !== tab) return false;
    if (platform && !i.campaign.platforms.includes(platform)) return false;
    if (search) {
      const haystack = `${i.campaign.title} ${i.brandName} ${i.campaign.category ?? ""}`.toLowerCase();
      if (!haystack.includes(search.toLowerCase())) return false;
    }
    return true;
  });

  return (
    <div>
      <div className="discovery-toolbar">
        <div className="topbar-search discovery-search">
          <Icon name="search" size={16} />
          <input type="text" placeholder="Search campaigns, brands or categories" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <CustomSelect
            ariaLabel="Platform"
            value={platform}
            onChange={setPlatform}
            options={[{ label: "All Platforms", value: "" }, ...platformOptions.map((p) => ({ label: p, value: p }))]}
          />
          {(search || platform) && (
            <button
              type="button"
              className="filter-clear-link"
              onClick={() => {
                setSearch("");
                setPlatform("");
              }}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <div className="deliv-filter-tabs mb-16">
        {TABS.map((t) => (
          <button type="button" key={t.key} className={tab === t.key ? "active" : ""} onClick={() => setTab(t.key)}>
            {t.label} ({t.key === "all" ? items.length : items.filter((i) => i.status === t.key).length})
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <div className="es-icon">
            <Icon name="campaigns" size={26} />
          </div>
          <h3>No campaigns here</h3>
          <p>Try a different tab, or clear your search and filters.</p>
        </div>
      ) : (
        <div className="grid grid-2 gap-16">
          {filtered.map((i) => (
            <CampaignCard item={i} country={country} key={i.campaign.id} />
          ))}
        </div>
      )}
    </div>
  );
}
