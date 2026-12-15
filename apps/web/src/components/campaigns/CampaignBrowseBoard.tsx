"use client";

import { useMemo, useState } from "react";
import { FeaturedBadge } from "@/components/ui/FeaturedBadge";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { TabsDropdown } from "@/components/ui/TabsDropdown";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { PlatformFilterDropdown } from "@/components/ui/PlatformFilterDropdown";
import { NicheFilterDropdown } from "@/components/ui/NicheFilterDropdown";
import { ALL_LOCATIONS, CountryStateFilter, locationLabel, type LocationValue } from "@/components/ui/CountryStateFilter";
import { matchesRegion, parseLocation, type Region } from "@/lib/geo-regions";
import { useGlobalSearch } from "@/components/shell/SearchContext";
import { DeadlineCountdown } from "@/components/campaigns/DeadlineCountdown";
import { fmtDate, fmtDateRange } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { COLLAB_STAGE_LABEL, CAMPAIGN_TYPE_META, CAMPAIGN_PLATFORMS } from "@brandgills/shared";
import type { CampaignBoardItem, CampaignBoardStatus, CreatorRequest } from "@/lib/creator-campaigns-data";
import { UnlockButton } from "@/components/access/UnlockButton";
import { unlockCampaignBrand } from "@/lib/actions/access";
import { CollabCard, SaveHeart, useSavedCollabs } from "@/components/campaigns/CollabCard";
import { isAnywhere } from "@/lib/geo-distance";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

// Creator → Find Collaborations: a sticky "discover" bar (search, status,
// platforms, type, categories, sort, view) over a grid or list of briefs.

type Tab = "open" | "requests" | "applied" | "rejected" | "saved";
// "New Campaigns" lists every open brief the creator can apply to (none had a tab since 15 Oct).
const TABS: { key: Tab; label: string }[] = [
  { key: "open", label: "New Campaigns" },
  { key: "requests", label: "Requests" },
  { key: "applied", label: "Applied" },
  { key: "rejected", label: "Rejected" },
  { key: "saved", label: "Saved" },
];

const NEAREST_OPTION = { label: "Nearest to me", value: "nearest" };
const SORT_OPTIONS = [
  { label: "Newest first", value: "newest" },
  { label: "Best fit for me", value: "fit" },
  { label: "Highest payout", value: "budget_high" },
  { label: "Closing soonest", value: "deadline_soon" },
];

export function StatusBadge({ status, stage, awaitingAgreement }: { status: CampaignBoardStatus; stage: string | null; awaitingAgreement?: boolean }) {
  if (awaitingAgreement) return <span className="badge badge-warning">Agreement pending</span>;
  if (status === "open") return <span className="badge badge-gold">Open to Apply</span>;
  if (status === "applied") return <span className="badge badge-info">Applied</span>;
  if (status === "rejected") return <span className="badge badge-neutral">Not Selected</span>;
  if (status === "completed") return <span className="badge badge-success">Completed</span>;
  return <span className="badge badge-warning">{stage ? COLLAB_STAGE_LABEL[stage as keyof typeof COLLAB_STAGE_LABEL] : "Active"}</span>;
}

function splitPlatforms(platforms: string[]): string[] {
  return Array.from(new Set(platforms.flatMap((p) => p.split(",")).map((p) => p.trim()).filter(Boolean)));
}

function statusPill(item: CampaignBoardItem): { label: string; tone: string } {
  if (item.awaitingAgreement) return { label: "Agreement pending", tone: "active" };
  if (item.status === "open") return { label: "Open", tone: "open" };
  if (item.status === "applied") return { label: "Applied", tone: "info" };
  if (item.status === "rejected") return { label: "Not selected", tone: "muted" };
  if (item.status === "completed") return { label: "Completed", tone: "done" };
  return { label: item.collabStage ? (COLLAB_STAGE_LABEL[item.collabStage] ?? "Active") : "Active", tone: "active" };
}

// A barter has no payout, whatever an older brief stored as its value.
const payoutOf = (i: CampaignBoardItem) => (i.campaign.campaign_type === "paid" && i.campaign.budget ? Math.round(Number(i.campaign.budget) / Math.max(1, i.campaign.creator_slots)) : null);
const typeLabel = (t: string) => CAMPAIGN_TYPE_META[t as keyof typeof CAMPAIGN_TYPE_META]?.label.replace(/ Campaign$/, "") ?? t;

function FitPill({ score }: { score: number | null }) {
  if (score === null) return null;
  return (
    <span className={`fx-fit ${score >= 75 ? "good" : score >= 50 ? "ok" : "low"}`} title="How well your stats match this brief">
      <Icon name="ai" size={10} /> {score}% fit
    </span>
  );
}

function Actions({ item, detailsLocked }: { item: CampaignBoardItem; detailsLocked?: boolean }) {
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
      <Link href={`/creator/campaigns/${c.id}`} className="btn btn-secondary btn-sm" title={detailsLocked ? "Campaign details aren't open on your plan" : undefined}>
        {detailsLocked && <Icon name="lock" size={12} />} Details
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

const BADGE_TONE: Record<string, string> = { open: "gold", info: "blue", muted: "muted", done: "green", active: "gold" };

function Card({ item, country, saved, onToggleSave, detailsLocked }: { item: CampaignBoardItem; country: string | null; saved: boolean; onToggleSave: () => void; detailsLocked?: boolean }) {
  const c = item.campaign;
  const pill = statusPill(item);
  const payout = payoutOf(item);
  const open = item.status === "open";
  return (
    <CollabCard
      href={`/creator/campaigns/${c.id}`}
      coverUrl={c.cover_url}
      brand={{ name: item.brandName, logoUrl: item.brandLogoUrl, verified: item.brandVerified, locked: item.brandLocked, featured: item.brandFeatured }}
      chips={[c.category, typeLabel(c.campaign_type)]}
      title={c.title}
      description={c.description}
      money={payout ? fmtCurrencyLocalized(payout, country) : null}
      deadline={open ? c.application_deadline : null}
      timeText={open && !c.application_deadline ? "Rolling" : null}
      tags={[...c.deliverables, ...c.platforms].map((label) => ({ label }))}
      coverStart={
        open && !detailsLocked ? null : (
          <>
            {!open && <span className={`cc-badge ${BADGE_TONE[pill.tone] ?? "muted"}`}>{pill.label}</span>}
            {detailsLocked && (
              <span className="cc-badge muted" title="Campaign details aren't open on your plan">
                <Icon name="lock" size={11} /> Details locked
              </span>
            )}
          </>
        )
      }
      coverEnd={
        item.fitScore !== null ? (
          <span className="cc-badge gold" title="How well your stats match this brief">
            <Icon name="ai" size={11} /> {item.fitScore}% fit
          </span>
        ) : null
      }
      aside={<SaveHeart on={saved} onToggle={onToggleSave} label={c.title} />}
    />
  );
}

function Row({ item, country, detailsLocked }: { item: CampaignBoardItem; country: string | null; detailsLocked?: boolean }) {
  const c = item.campaign;
  const pill = statusPill(item);
  const payout = payoutOf(item);
  return (
    <article className="fx-row">
      <Link href={`/creator/campaigns/${c.id}`} className={`fx-thumb${c.cover_url ? "" : " empty"}`} style={c.cover_url ? { backgroundImage: `url('${c.cover_url}')` } : undefined}>
        {!c.cover_url && (item.brandLocked ? <Icon name="lock" size={14} /> : <Icon name="creators" size={16} />)}
      </Link>
      <div className="fx-row-main">
        <div className="fx-row-top">
          <span className={`fx-status ${pill.tone}`}>{pill.label}</span>
          <span className={`fx-row-brand${item.brandLocked ? " locked" : ""}`}>{item.brandName}</span>
          {item.brandFeatured && <FeaturedBadge />}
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
      <Actions item={item} detailsLocked={detailsLocked} />
    </article>
  );
}

function RequestRow({ request: r, country }: { request: CreatorRequest; country: string | null }) {
  const href = `/creator/collaborations/${r.collaborationId}`;
  return (
    <article className="fx-row fx-req-row">
      <Link href={href} className={`fx-thumb${r.brandLogoUrl ? "" : " empty"}`} style={r.brandLogoUrl ? { backgroundImage: `url('${r.brandLogoUrl}')` } : undefined} aria-hidden tabIndex={-1}>
        {!r.brandLogoUrl && <Icon name="creators" size={16} />}
      </Link>
      <div className="fx-row-main">
        <div className="fx-row-top">
          <span className={`fx-status ${r.needsReply ? "open" : "active"}`}>{r.needsReply ? "Reply needed" : "Agreement pending"}</span>
          <span className="fx-row-brand">{r.brandName}</span>
        </div>
        <Link href={href} className="fx-row-title">
          {r.campaignTitle ?? "Collaboration request"}
        </Link>
        <span className="fx-plats">
          {r.platform?.split(",").map((p) => p.trim()).filter(Boolean).map((p) => (
            <span key={p} title={p}>
              <PlatformBadge name={p} iconOnly />
            </span>
          ))}
          <span className="fx-type">Sent {fmtDate(r.createdAt)}</span>
        </span>
      </div>
      <div className="fx-req-stats">
        <div className="fx-row-stat">
          <small>Offer</small>
          <b className="gold">{r.amount ? fmtCurrencyLocalized(r.amount, country) : "—"}</b>
        </div>
        <div className="fx-row-stat">
          <small>Deadline</small>
          <b>{r.deadline ? fmtDate(r.deadline) : "—"}</b>
        </div>
      </div>
      <div className="fx-req-acts">
        <Link href={`/creator/chat/${r.collaborationId}`} className="btn btn-secondary btn-sm">
          <Icon name="chatDouble" size={13} /> Chat
        </Link>
        <Link href={href} className="btn btn-gold btn-sm">
          {r.needsReply ? "View request" : "Open"}
        </Link>
      </div>
    </article>
  );
}

export function CampaignBrowseBoard({
  items,
  niches,
  requests = [],
  country,
  defaultRegion,
  origin = null,
  distances = {},
  detailsLocked = false,
}: {
  /** The creator's plan leaves "View campaign details" locked: the Details buttons show a lock. */
  detailsLocked?: boolean;
  items: CampaignBoardItem[];
  /** Admin → Niches. */
  niches: string[];
  /** What brands sent this creator directly (only on the creator's board). */
  requests?: CreatorRequest[];
  country: string | null;
  /** The creator's own country/state — the starting filter, which they can clear or change. */
  defaultRegion?: Region;
  /** The creator's own city (from their profile) — the centre of the circles. */
  origin?: { label: string; located: boolean } | null;
  /** Campaign id → km from the creator, for campaigns that could be placed on the map. */
  distances?: Record<string, number>;
}) {
  const { query: search, setQuery: setSearch } = useGlobalSearch();
  // A notification links here with ?tab=requests, also while the board is already open.
  const askedForRequests = useSearchParams().get("tab") === "requests";
  const [tab, setTab] = useState<Tab>(askedForRequests || requests.some((r) => r.needsReply) ? "requests" : "open");
  const [wasAsked, setWasAsked] = useState(askedForRequests);
  if (askedForRequests !== wasAsked) {
    setWasAsked(askedForRequests);
    if (askedForRequests) setTab("requests");
  }
  const chooseTab = (next: Tab) => {
    setTab(next);
    // Leave the link behind, so the same notification can bring the creator back to Requests.
    if (askedForRequests && next !== "requests") window.history.replaceState(null, "", window.location.pathname);
  };
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [region, setRegion] = useState<LocationValue>({ country: defaultRegion?.country ?? "", state: defaultRegion?.state ?? "", city: defaultRegion?.city ?? "" });
  const [categories, setCategories] = useState<string[]>([]);
  const [type, setType] = useState("");
  const hasOrigin = !!origin?.located;
  const [sort, setSort] = useState(hasOrigin ? "nearest" : "newest");
  const [radius, setRadius] = useState(0);
  const includeRemote = true;
  const [view, setView] = useState<"grid" | "list">("grid");
  const { saved, toggle: toggleSaved } = useSavedCollabs();

  const platformOptions = useMemo(() => Array.from(new Set([...CAMPAIGN_PLATFORMS, ...items.flatMap((i) => splitPlatforms(i.campaign.platforms))])), [items]);
  const regions = useMemo(() => new Map(items.map((i) => [i, parseLocation(i.campaign.location)])), [items]);
  // Admin's niches, plus any other category already on a campaign.
  const categoryOptions = useMemo(() => Array.from(new Set([...niches, ...items.map((i) => i.campaign.category).filter((c): c is string => !!c)])).sort((a, b) => a.localeCompare(b)), [items, niches]);
  const typeOptions = useMemo(() => Array.from(new Set(items.map((i) => i.campaign.campaign_type))), [items]);

  const q = search.trim().toLowerCase();
  const inTab = (i: CampaignBoardItem, t: Tab) => (t === "requests" ? false : t === "saved" ? saved.has(i.campaign.id) : i.status === t);
  const passesFilters = (i: CampaignBoardItem) => {
    if (platforms.length && !platforms.some((p) => splitPlatforms(i.campaign.platforms).includes(p))) return false;
    if (!matchesRegion(i.campaign.location, regions.get(i)!, region)) return false;
    if (categories.length && !categories.includes(i.campaign.category ?? "")) return false;
    if (type && i.campaign.campaign_type !== type) return false;
    if (q && !`${i.campaign.title} ${i.brandName} ${i.campaign.category ?? ""}`.toLowerCase().includes(q)) return false;
    return true;
  };
  const km = (i: CampaignBoardItem): number | undefined => distances[i.campaign.id];
  const isRemote = (i: CampaignBoardItem) => isAnywhere(i.campaign.location);
  // Inside the chosen circle — or open to everyone, when remote ones are included.
  const inRadius = (i: CampaignBoardItem) => !radius || (isRemote(i) ? includeRemote : (km(i) ?? Infinity) <= radius);
  const base = items.filter((i) => passesFilters(i) && inRadius(i));
  const q2 = search.trim().toLowerCase();
  // Requests are personal, so the browsing filters (country, niche…) don't hide them; only the search does.
  const shownRequests = requests.filter((r) => !q2 || `${r.brandName} ${r.campaignTitle ?? ""} ${r.platform ?? ""}`.toLowerCase().includes(q2));
  const countFor = (t: Tab) => (t === "requests" ? shownRequests.length : base.filter((i) => inTab(i, t)).length);
  const filtered = base.filter((i) => inTab(i, tab));

  // Featured brands (Admin → Featured) lead the default orders (nearest / newest), position 1 first.
  const featuredKey = (i: CampaignBoardItem) => (i.brandFeatured ? (i.brandFeaturedRank ?? 1000) : 10_000);
  const sorted = [...filtered].sort((a, b) => {
    if ((sort === "nearest" || sort === "newest") && featuredKey(a) !== featuredKey(b)) return featuredKey(a) - featuredKey(b);
    if (sort === "nearest") {
      const d = (km(a) ?? Infinity) - (km(b) ?? Infinity);
      if (d !== 0 && Number.isFinite(d)) return d;
      if (km(a) !== undefined && km(b) === undefined) return -1;
      if (km(a) === undefined && km(b) !== undefined) return 1;
    }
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
    ...(region.country ? [{ key: "location", label: locationLabel(region), clear: () => setRegion(ALL_LOCATIONS) }] : []),
    ...(radius ? [{ key: "radius", label: `Within ${radius.toLocaleString("en-IN")} km`, clear: () => setRadius(0) }] : []),
    ...categories.map((c) => ({ key: `cat-${c}`, label: c, clear: () => setCategories((xs) => xs.filter((x) => x !== c)) })),
    ...(type ? [{ key: "type", label: typeLabel(type), clear: () => setType("") }] : []),
  ];
  const clearAll = () => {
    setSearch("");
    setPlatforms([]);
    setRegion(ALL_LOCATIONS);
    setRadius(0);
    setCategories([]);
    setType("");
  };

  return (
    <div className="fx">
      <div className="fx-bar fx-inline fx-browse">
        <div className="fx-bar-row">
          <label className="fx-search">
            <Icon name="search" size={16} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by brand, collaboration or niche…" aria-label="Search collaborations" />
            <FieldSuggest kind="campaign_search" />
            {search && (
              <button type="button" onClick={() => setSearch("")} aria-label="Clear search">
                <Icon name="close" size={12} />
              </button>
            )}
          </label>
          <div className="fx-sort">
            <Icon name="filter" size={13} />
            <CustomSelect ariaLabel="Sort" value={sort} onChange={setSort} options={hasOrigin ? [NEAREST_OPTION, ...SORT_OPTIONS] : SORT_OPTIONS} />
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
          <TabsDropdown ariaLabel="Filter campaigns" value={tab} onChange={chooseTab} options={TABS.map((t) => ({ key: t.key, label: t.label, count: countFor(t.key) }))} />
          <PlatformFilterDropdown options={platformOptions} selected={platforms} onChange={setPlatforms} />
          <CountryStateFilter regions={Array.from(regions.values())} value={region} onChange={setRegion} />
          {categoryOptions.length > 0 && <NicheFilterDropdown options={categoryOptions} selected={categories} onChange={setCategories} />}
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

      </div>

      <div className="fx-summary">
        <span>
          {tab === "requests" ? (
            <>
              <b>{shownRequests.length}</b> request{shownRequests.length === 1 ? "" : "s"}
            </>
          ) : (
            <>
              <b>{sorted.length}</b> collaboration{sorted.length === 1 ? "" : "s"}
            </>
          )}
        </span>
        {tab !== "requests" && activeFilters.map((f) => (
          <button type="button" key={f.key} className="fx-active" onClick={f.clear}>
            {f.label} <Icon name="close" size={10} />
          </button>
        ))}
        {tab !== "requests" && activeFilters.length > 1 && (
          <button type="button" className="fx-clear" onClick={clearAll}>
            Clear all
          </button>
        )}
      </div>

      {tab === "requests" ? (
        shownRequests.length === 0 ? (
          <div className="fx-empty">
            <span className="fx-empty-ic">
              <Icon name="send" size={24} />
            </span>
            <b>{q2 ? "No requests match" : "No requests yet"}</b>
            <p>{q2 ? "Try a different search." : "When a brand invites you to collaborate, it shows up here."}</p>
          </div>
        ) : (
          <div className="fx-list">
            {shownRequests.map((r) => (
              <RequestRow request={r} country={country} key={r.collaborationId} />
            ))}
          </div>
        )
      ) : sorted.length === 0 ? (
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
            <Card item={i} country={country} key={i.campaign.id} saved={saved.has(i.campaign.id)} onToggleSave={() => toggleSaved(i.campaign.id)} detailsLocked={detailsLocked} />
          ))}
        </div>
      ) : (
        <div className="fx-list">
          {sorted.map((i) => (
            <Row item={i} country={country} key={i.campaign.id} detailsLocked={detailsLocked} />
          ))}
        </div>
      )}
    </div>
  );
}
