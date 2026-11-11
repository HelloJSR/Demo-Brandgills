"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Icon } from "@/components/icons/Icon";
import { StageBadge } from "./StageBadge";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useGlobalSearch } from "@/components/shell/SearchContext";
import { fmtDate } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { CAMPAIGN_TYPE_META, COLLAB_STAGE_LABEL, type CollabStage } from "@brandgills/shared";
import { CollabCard, SaveHeart, useSavedCollabs } from "@/components/campaigns/CollabCard";

export interface CollaborationRow {
  id: string;
  otherPartyName: string;
  otherPartyAvatarUrl: string | null;
  /** Blue tick: the other party is verified by BrandGills. */
  otherPartyVerified: boolean;
  campaignTitle: string | null;
  description: string | null;
  category: string | null;
  campaignType: string | null;
  /** Content formats + platforms from the brief. */
  tags: string[];
  coverUrl: string | null;
  platform: string | null;
  amount: number | null;
  stage: CollabStage;
  deadline: string | null;
}

type ViewMode = "table" | "grid";
const FINISHED = new Set<CollabStage>(["payment", "completion", "rating", "declined", "cancelled"]);
type TabKey = "all" | "invitation" | "negotiation" | "agreement" | "active" | "payment" | "completed" | "declined";

const STAGE_GROUP: Record<CollabStage, Exclude<TabKey, "all">> = {
  invitation: "invitation",
  application: "negotiation",
  negotiation: "negotiation",
  agreement: "agreement",
  scheduling: "agreement",
  escrow_funded: "active",
  content_creation: "active",
  content_submission: "active",
  review: "active",
  revision: "active",
  approval: "payment",
  payment: "payment",
  completion: "completed",
  rating: "completed",
  declined: "declined",
  cancelled: "declined",
};

const TABS: { key: TabKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "invitation", label: "Invitation" },
  { key: "negotiation", label: "Negotiation" },
  { key: "agreement", label: "Agreement" },
  { key: "active", label: "Active" },
  { key: "payment", label: "Payment" },
  { key: "completed", label: "Completed" },
  // Declined offers and collaborations cancelled by either side or BrandGills.
  { key: "declined", label: "Cancelled" },
];

const SORT_OPTIONS = [
  { label: "Newest First", value: "newest" },
  { label: "Oldest First", value: "oldest" },
  { label: "Amount: High to Low", value: "amount_high" },
  { label: "Amount: Low to High", value: "amount_low" },
  { label: "Deadline: Soonest", value: "deadline_soon" },
  { label: "Deadline: Latest", value: "deadline_late" },
];

export function CollaborationBoard({ rows, basePath, country }: { rows: CollaborationRow[]; basePath: string; country: string | null }) {
  const { query: search, setQuery: setSearch } = useGlobalSearch();
  const [tab, setTab] = useState<TabKey>("all");
  const [view, setView] = useState<ViewMode>("grid");
  const { saved, toggle: toggleSaved } = useSavedCollabs();
  const [platform, setPlatform] = useState("");
  const [sort, setSort] = useState("newest");

  const platformOptions = useMemo(() => Array.from(new Set(rows.map((r) => r.platform).filter((p): p is string => !!p))).sort(), [rows]);

  const filtered = useMemo(() => {
    const filteredRows = rows.filter((r) => {
      if (tab !== "all" && STAGE_GROUP[r.stage] !== tab) return false;
      if (platform && r.platform !== platform) return false;
      if (search) {
        const haystack = `${r.otherPartyName} ${r.campaignTitle ?? ""}`.toLowerCase();
        if (!haystack.includes(search.toLowerCase())) return false;
      }
      return true;
    });
    // Rows arrive newest first.
    const order = new Map(rows.map((r, i) => [r.id, i]));
    return [...filteredRows].sort((a, b) => {
      if (sort === "oldest") return (order.get(b.id) ?? 0) - (order.get(a.id) ?? 0);
      if (sort === "amount_high") return Number(b.amount ?? 0) - Number(a.amount ?? 0);
      if (sort === "amount_low") return Number(a.amount ?? 0) - Number(b.amount ?? 0);
      if (sort === "deadline_late") {
        const ad = a.deadline ? new Date(a.deadline).getTime() : -Infinity;
        const bd = b.deadline ? new Date(b.deadline).getTime() : -Infinity;
        return bd - ad;
      }
      if (sort === "deadline_soon") {
        const ad = a.deadline ? new Date(a.deadline).getTime() : Infinity;
        const bd = b.deadline ? new Date(b.deadline).getTime() : Infinity;
        return ad - bd;
      }
      return 0;
    });
  }, [rows, search, tab, platform, sort]);

  return (
    <div>
      <div className="fx-bar fx-inline mb-16">
        <div className="fx-bar-row">
          <label className="fx-search">
            <Icon name="search" size={16} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by creator, brand or collaboration…" aria-label="Search collaborations" />
            {search && (
              <button type="button" onClick={() => setSearch("")} aria-label="Clear search">
                <Icon name="close" size={12} />
              </button>
            )}
          </label>
          <div className="fx-sort">
            <Icon name="social" size={13} />
            <CustomSelect
              ariaLabel="Platform"
              value={platform}
              onChange={setPlatform}
              options={[{ label: "All Platforms", value: "" }, ...platformOptions.map((p) => ({ label: p, value: p }))]}
            />
          </div>
          <div className="fx-sort">
            <Icon name="filter" size={13} />
            <CustomSelect ariaLabel="Sort" value={sort} onChange={setSort} options={SORT_OPTIONS} />
          </div>
          <div className="fx-view" role="group" aria-label="View">
            <button type="button" className={view === "table" ? "active" : ""} onClick={() => setView("table")} aria-label="Table view" title="Table">
              <Icon name="list" size={15} />
            </button>
            <button type="button" className={view === "grid" ? "active" : ""} onClick={() => setView("grid")} aria-label="Grid view" title="Grid">
              <Icon name="grid" size={15} />
            </button>
          </div>
        </div>
        <div className="fx-bar-row wrap">
          <div className="fx-tabs" role="tablist">
            {TABS.map((t) => (
              <button type="button" role="tab" aria-selected={tab === t.key} key={t.key} className={tab === t.key ? "active" : ""} onClick={() => setTab(t.key)}>
                {t.label} <span>{t.key === "all" ? rows.length : rows.filter((r) => STAGE_GROUP[r.stage] === t.key).length}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <div className="es-icon">
            <Icon name="collab" size={26} />
          </div>
          <h3>No collaborations here</h3>
          <p>Try a different tab, or clear your search.</p>
        </div>
      ) : view === "table" ? (
        <div className="table-wrap">
          <table className="dtable">
            <thead>
              <tr>
                <th>Collaboration</th>
                <th>Platform</th>
                <th>Amount</th>
                <th>Stage</th>
                <th>Deadline</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div className="flex items-center gap-10">
                      <div className="avatar sz-36">
                        {r.otherPartyAvatarUrl ? <Image src={r.otherPartyAvatarUrl} alt={r.otherPartyName} fill sizes="36px" /> : <Icon name="creators" size={16} />}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div className="fw-600">{r.otherPartyName}</div>
                        {r.campaignTitle && <div className="text-xs text-muted">{r.campaignTitle}</div>}
                      </div>
                    </div>
                  </td>
                  <td>{r.platform ? <PlatformBadge name={r.platform} /> : <span className="text-muted">—</span>}</td>
                  <td className="fw-600">{fmtCurrencyLocalized(r.amount ?? 0, country)}</td>
                  <td>
                    <StageBadge stage={r.stage} />
                  </td>
                  <td>{r.deadline ? fmtDate(r.deadline) : "—"}</td>
                  <td>
                    <Link href={`${basePath}/${r.id}`} className="btn btn-secondary btn-sm">
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="fx-grid">
          {filtered.map((r) => (
            <CollabCard
              key={r.id}
              href={`${basePath}/${r.id}`}
              coverUrl={r.coverUrl}
              brand={{ name: r.otherPartyName, logoUrl: r.otherPartyAvatarUrl, verified: r.otherPartyVerified }}
              chips={[r.category, r.campaignType ? (CAMPAIGN_TYPE_META[r.campaignType as keyof typeof CAMPAIGN_TYPE_META]?.label.replace(/ Campaign$/, "") ?? r.campaignType) : null]}
              title={r.campaignTitle || "Direct Collaboration"}
              description={r.description}
              money={r.amount ? fmtCurrencyLocalized(r.amount, country) : null}
              deadline={FINISHED.has(r.stage) ? null : r.deadline}
              timeText={FINISHED.has(r.stage) && r.deadline ? fmtDate(r.deadline) : null}
              tags={r.tags.map((label) => ({ label }))}
              coverStart={<span className={`cc-badge ${r.stage === "declined" || r.stage === "cancelled" ? "muted" : FINISHED.has(r.stage) ? "green" : "gold"}`}>{COLLAB_STAGE_LABEL[r.stage] ?? r.stage}</span>}
              aside={<SaveHeart on={saved.has(r.id)} onToggle={() => toggleSaved(r.id)} label={r.campaignTitle || "collaboration"} />}
            />
          ))}
        </div>
      )}
    </div>
  );
}
