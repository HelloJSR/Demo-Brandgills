"use client";

import { useActionState, useMemo, useState, type ChangeEvent } from "react";
import { addPortfolioItem, deletePortfolioItem, updatePortfolioItem, type ActionState } from "@/app/creator/profile/actions";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { PlatformMultiSelect } from "@/components/ui/PlatformMultiSelect";
import { fmtDate } from "@/lib/format";
import { PORTFOLIO_PLATFORMS as PLATFORMS, platformsOf, type PortfolioCollab, type PortfolioItem } from "@/lib/portfolio";

// Creator → Portfolio: stats, the brands worked with, filterable cards (grid
// or list) with platform badges and result chips, and Add / Edit in a popup
// with a live banner preview. Add can start from a completed BrandGills
// collaboration ("Verified on BrandGills") or be filled in manually.

/** "220K reach, 8.4% engagement" → ["220K reach", "8.4% engagement"] */
function chipsOf(text: string | null): string[] {
  return (text ?? "")
    .split(/,|·|\||\band\b/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3);
}

/** Biggest number in a result, for "Best result" sorting (220K → 220000). */
function scoreOf(text: string | null): number {
  let best = 0;
  for (const m of (text ?? "").matchAll(/(\d+(?:\.\d+)?)\s*([kKmM])?/g)) {
    const n = Number(m[1]) * (m[2]?.toLowerCase() === "m" ? 1_000_000 : m[2]?.toLowerCase() === "k" ? 1_000 : 1);
    if (n > best) best = n;
  }
  return best;
}

/** "From BrandGills": the creator's completed collaborations to pick from. */
function CollabPicker({ collabs, onPick, onManual }: { collabs: PortfolioCollab[]; onPick: (c: PortfolioCollab) => void; onManual: () => void }) {
  return (
    <div className="pfs-collabs">
      {collabs.length === 0 ? (
        <div className="pfs-collabs-empty">
          <b>No completed collaborations yet</b>
          Once a BrandGills collaboration is completed, it shows up here and can be added in one click.
        </div>
      ) : (
        <>
          <p className="pfs-collabs-lead">
            Your completed collaborations on BrandGills. Pick one: brand, campaign, platforms and what you delivered fill in automatically, and it gets a <b>Verified on BrandGills</b> badge.
          </p>
          {collabs.map((c) => (
            <button type="button" key={c.id} className="pfs-collab" disabled={c.inPortfolio} onClick={() => onPick(c)}>
              <span className="pfs-collab-logo">{c.brand.slice(0, 1).toUpperCase()}</span>
              <span className="pfs-collab-main">
                <b>{c.campaign || "Direct collaboration"}</b>
                <small>
                  {c.brand} · completed {fmtDate(c.completedAt)}
                </small>
                <span className="pfs-collab-meta">
                  {c.platforms.map((p) => (
                    <span key={p}>
                      <PlatformBadge name={p} iconOnly /> {p}
                    </span>
                  ))}
                  {c.delivered && <span>{c.delivered}</span>}
                  {c.rating != null && <span>★ {c.rating}</span>}
                </span>
              </span>
              <span className="pfs-collab-cta">
                {c.inPortfolio ? (
                  <>
                    <Icon name="check" size={13} /> In portfolio
                  </>
                ) : (
                  <>
                    Use this <Icon name="chevronRight" size={13} />
                  </>
                )}
              </span>
            </button>
          ))}
        </>
      )}
      <button type="button" className="pfs-manual-link" onClick={onManual}>
        Work done outside BrandGills? <b>Add it manually</b>
      </button>
    </div>
  );
}

/** Add: choose "From BrandGills" or "Add manually" first. Edit: straight to the form. */
function PortfolioAdd({ collabs, onDone }: { collabs: PortfolioCollab[]; onDone: () => void }) {
  const open = collabs.filter((c) => !c.inPortfolio).length;
  const [mode, setMode] = useState<"brandgills" | "manual">(open ? "brandgills" : "manual");
  const [picked, setPicked] = useState<PortfolioCollab | null>(null);
  return (
    <>
      <div className="pfs-src" role="tablist" aria-label="Add from">
        <button type="button" role="tab" aria-selected={mode === "brandgills"} className={mode === "brandgills" ? "active" : ""} onClick={() => setMode("brandgills")}>
          <Icon name="collab" size={14} /> From BrandGills {open > 0 && <b>{open}</b>}
        </button>
        <button type="button" role="tab" aria-selected={mode === "manual"} className={mode === "manual" ? "active" : ""} onClick={() => setMode("manual")}>
          <Icon name="edit" size={14} /> {picked ? "Details" : "Add manually"}
        </button>
      </div>
      {mode === "brandgills" ? (
        <CollabPicker
          collabs={collabs}
          onPick={(c) => {
            setPicked(c);
            setMode("manual");
          }}
          onManual={() => {
            setPicked(null);
            setMode("manual");
          }}
        />
      ) : (
        <PortfolioForm key={picked?.id ?? "manual"} item={null} collab={picked} onUnlink={() => setPicked(null)} onDone={onDone} />
      )}
    </>
  );
}

function PortfolioForm({ item, collab, onUnlink, onDone }: { item: PortfolioItem | null; collab?: PortfolioCollab | null; onUnlink?: () => void; onDone: () => void }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(item ? updatePortfolioItem : addPortfolioItem, undefined);
  const [preview, setPreview] = useState<string | null>(item?.cover_url ?? null);
  const [platforms, setPlatforms] = useState<string[]>(() => (collab ? collab.platforms : platformsOf(item?.platform)));
  const verified = !!collab || !!item?.collaboration_id;
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state?.success) onDone();
  }
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => setPreview(r.result as string);
    r.readAsDataURL(f);
  };

  return (
    <form action={formAction} className="pfs-form">
      {state?.error && <div className="auth-error">{state.error}</div>}
      {item && <input type="hidden" name="id" value={item.id} />}
      {collab && <input type="hidden" name="collaboration_id" value={collab.id} />}
      {verified && (
        <div className="pfs-verified">
          <Icon name="shield" size={14} />
          <span>
            <b>Verified on BrandGills</b>
            {collab ? ` · ${collab.campaign || "Direct collaboration"} with ${collab.brand}` : " · the brand comes from your completed collaboration"}
          </span>
          {collab && onUnlink && (
            <button type="button" onClick={onUnlink}>
              Unlink
            </button>
          )}
        </div>
      )}
      <label className={`pfs-banner${preview ? "" : " is-empty"}`} style={preview ? { backgroundImage: `url('${preview}')` } : undefined}>
        {!preview && (
          <span>
            <Icon name="image" size={22} />
            Add a banner (16:9 looks best)
          </span>
        )}
        <span className="pfs-banner-btn">
          <Icon name="upload" size={13} /> {preview ? "Change banner" : "Upload banner"}
        </span>
        <input name="cover_photo" type="file" accept="image/*" className="visually-hidden" onChange={pick} />
      </label>
      <div className="input-row">
        <div className="field">
          <label htmlFor="pf_brand">
            Brand Name <span className="req">*</span>
          </label>
          <input id="pf_brand" name="brand_name" type="text" placeholder="Luxeva Cosmetics" defaultValue={collab?.brand ?? item?.brand_name ?? ""} readOnly={verified} required />
        </div>
        <div className="field">
          <label htmlFor="pf_project">Project / collaboration</label>
          <input id="pf_project" name="campaign_name" type="text" placeholder="Vitamin C Glow Week" defaultValue={collab ? (collab.campaign ?? "") : (item?.campaign_name ?? "")} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="pf_platform">Platform</label>
        <PlatformMultiSelect id="pf_platform" name="platform" options={PLATFORMS} value={platforms} onChange={setPlatforms} placeholder="Select platforms" />
      </div>
      <div className="field">
        <label htmlFor="pf_result">Results</label>
        <input id="pf_result" name="result_text" type="text" placeholder="220K reach, 8.4% engagement, 1.2K saves" defaultValue={collab ? collab.delivered : (item?.result_text ?? "")} />
        <div className="hint">Separate results with commas — each becomes a highlight chip.</div>
      </div>
      <div className="pfs-form-actions">
        <button className="btn btn-gold" type="submit" disabled={pending}>
          <Icon name={item ? "check" : "plus"} size={15} /> {pending ? "Saving…" : item ? "Save changes" : "Add Portfolio Item"}
        </button>
        <button className="btn btn-secondary" type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Platform badge on a card: every icon, then the name (or "3 platforms"). */
function PlatformTag({ value }: { value: string | null }) {
  const list = platformsOf(value);
  if (!list.length) return null;
  return (
    <span className="pfs-plat">
      {list.map((p) => (
        <PlatformBadge key={p} name={p} iconOnly />
      ))}{" "}
      {list.length === 1 ? list[0] : `${list.length} platforms`}
    </span>
  );
}

const VerifiedBadge = () => (
  <span className="pfs-verified-badge" title="Imported from a completed BrandGills collaboration">
    <Icon name="shield" size={11} /> Verified on BrandGills
  </span>
);

export function PortfolioShowcase({ items, collabs = [] }: { items: PortfolioItem[]; collabs?: PortfolioCollab[] }) {
  const [editing, setEditing] = useState<PortfolioItem | "new" | null>(null);
  const [platform, setPlatform] = useState("");
  const [sort, setSort] = useState<"newest" | "best" | "az">("newest");
  const [view, setView] = useState<"grid" | "list">("grid");

  const brands = useMemo(() => Array.from(new Set(items.map((i) => i.brand_name.trim()).filter(Boolean))), [items]);
  const platforms = useMemo(() => Array.from(new Set(items.flatMap((i) => platformsOf(i.platform)))), [items]);
  const ALL_PLATFORMS = useMemo(() => Array.from(new Set([...PLATFORMS, ...platforms])), [platforms]);
  const best = useMemo(() => [...items].sort((a, b) => scoreOf(b.result_text) - scoreOf(a.result_text))[0], [items]);

  const shown = items
    .filter((i) => !platform || platformsOf(i.platform).includes(platform))
    .slice()
    .sort((a, b) => (sort === "best" ? scoreOf(b.result_text) - scoreOf(a.result_text) : sort === "az" ? (a.campaign_name || a.brand_name).localeCompare(b.campaign_name || b.brand_name) : 0));

  const actions = (p: PortfolioItem) => (
    <span className="pfs-actions">
      <button type="button" className="pfs-act" title="Edit" aria-label="Edit" onClick={() => setEditing(p)}>
        <Icon name="edit" size={13} />
      </button>
      <form action={deletePortfolioItem.bind(null, p.id)}>
        <button type="submit" className="pfs-act" title="Delete" aria-label="Delete">
          <Icon name="trash" size={13} />
        </button>
      </form>
    </span>
  );

  return (
    <div className="pfs">
      <div className="pfs-top">
        <div className="pfs-stats">
          <div>
            <span className="pfs-stat-ic">
              <Icon name="image" size={15} />
            </span>
            <small>Projects</small>
            <b>{items.length}</b>
          </div>
          <div>
            <span className="pfs-stat-ic">
              <Icon name="brands" size={15} />
            </span>
            <small>Brands worked with</small>
            <b>{brands.length}</b>
          </div>
          <div>
            <span className="pfs-stat-ic">
              <Icon name="social" size={15} />
            </span>
            <small>Platforms</small>
            <b>{platforms.length}</b>
          </div>
          <div className="is-best">
            <span className="pfs-stat-ic">
              <Icon name="trendUp" size={15} />
            </span>
            <small>Best result</small>
            <b>{best?.result_text ? chipsOf(best.result_text)[0] : "—"}</b>
          </div>
        </div>
        <button type="button" className="btn btn-gold pfs-add" onClick={() => setEditing("new")}>
          <Icon name="plus" size={15} /> Add Portfolio
        </button>
      </div>

      {brands.length > 0 && (
        <div className="pfs-brands">
          <span>Trusted by</span>
          {brands.slice(0, 8).map((b) => (
            <span className="pfs-brand" key={b} title={b}>
              <i>{b.slice(0, 1).toUpperCase()}</i>
              {b}
            </span>
          ))}
          {brands.length > 8 && <span className="pfs-more">+{brands.length - 8} more</span>}
        </div>
      )}

      {items.length > 0 && (
        <div className="pfs-bar">
          <div className="pfs-filter">
            <CustomSelect
              ariaLabel="Platform"
              icon="social"
              value={platform}
              onChange={setPlatform}
              options={[
                { label: `All platforms (${items.length})`, value: "" },
                ...ALL_PLATFORMS.map((p) => ({ label: `${p} (${items.filter((i) => platformsOf(i.platform).includes(p)).length})`, value: p })),
              ]}
            />
          </div>
          <div className="pfs-tools">
            <div className="pfs-filter">
              <CustomSelect
                ariaLabel="Sort"
                icon="filter"
                value={sort}
                onChange={(v) => setSort(v as typeof sort)}
                options={[
                  { label: "Newest first", value: "newest" },
                  { label: "Best result", value: "best" },
                  { label: "A – Z", value: "az" },
                ]}
              />
            </div>
            <div className="pfs-view" role="group" aria-label="View">
              <button type="button" className={view === "grid" ? "active" : ""} onClick={() => setView("grid")} aria-label="Grid view">
                <Icon name="grid" size={14} />
              </button>
              <button type="button" className={view === "list" ? "active" : ""} onClick={() => setView("list")} aria-label="List view">
                <Icon name="list" size={14} />
              </button>
            </div>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <div className="pfs-empty">
          <span>
            <Icon name="image" size={26} />
          </span>
          <b>Show brands what you&apos;ve already done</b>
          <p>Add past collaborations with a banner and results — they appear here, on your profile and in your Media Kit.</p>
          <button type="button" className="btn btn-gold" onClick={() => setEditing("new")}>
            <Icon name="plus" size={15} /> Add your first project
          </button>
        </div>
      ) : view === "grid" ? (
        <div className="pfs-grid">
          {shown.map((p) => (
            <article className="pfs-card" key={p.id}>
              <div className={`pfs-cover${p.cover_url ? "" : " is-empty"}`}>
                {p.cover_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.cover_url} alt="" />
                ) : (
                  <span className="pfs-cover-ph">{(p.campaign_name || p.brand_name).slice(0, 1).toUpperCase()}</span>
                )}
                <span className="pfs-shade" />
                {(p.platform || p.collaboration_id) && (
                  <span className="pfs-tags">
                    <PlatformTag value={p.platform} />
                    {p.collaboration_id && <VerifiedBadge />}
                  </span>
                )}
                {actions(p)}
                <span className="pfs-cap">
                  <b>{p.campaign_name || p.brand_name}</b>
                  <small>{p.brand_name}</small>
                </span>
              </div>
              <div className="pfs-chipsrow">
                {chipsOf(p.result_text).length ? chipsOf(p.result_text).map((c) => <span key={c}>{c}</span>) : <span className="is-empty">No results added</span>}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="pfs-list">
          {shown.map((p) => (
            <article className="pfs-row" key={p.id}>
              <span className={`pfs-thumb${p.cover_url ? "" : " is-empty"}`} style={p.cover_url ? { backgroundImage: `url('${p.cover_url}')` } : undefined}>
                {!p.cover_url && (p.campaign_name || p.brand_name).slice(0, 1).toUpperCase()}
              </span>
              <span className="pfs-row-main">
                <b>{p.campaign_name || p.brand_name}</b>
                <small>
                  {p.brand_name}
                  {p.platform ? ` · ${platformsOf(p.platform).join(", ")}` : ""}
                </small>
                {p.collaboration_id && <VerifiedBadge />}
              </span>
              <span className="pfs-chipsrow">
                {chipsOf(p.result_text).map((c) => (
                  <span key={c}>{c}</span>
                ))}
              </span>
              {actions(p)}
            </article>
          ))}
        </div>
      )}

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing && editing !== "new" ? "Edit portfolio item" : "Add a portfolio item"} wide>
        {editing === "new" && <PortfolioAdd collabs={collabs} onDone={() => setEditing(null)} />}
        {editing !== null && editing !== "new" && <PortfolioForm key={editing.id} item={editing} onDone={() => setEditing(null)} />}
      </Modal>
    </div>
  );
}
