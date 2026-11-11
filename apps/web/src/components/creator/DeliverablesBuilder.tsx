"use client";

import { useEffect, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent, type RefObject } from "react";
import { Icon } from "@/components/icons/Icon";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import {
  DELIVERABLE_EXTRAS,
  DELIVERABLE_PLATFORMS,
  DELIVERABLE_TEMPLATES,
  MAX_QTY,
  detailOptions,
  formatsFor,
  itemKey,
  parseDeliverables,
  platformColor,
  serializeDeliverables,
  serializeRates,
  type DeliverableItem,
  type DeliverablesState,
} from "@/lib/package-deliverables";

// Packages & Pricing → Deliverables. Platform tabs → format tiles with a
// counter, detail (duration / frames / slides) and optional rate each →
// custom items, extras, templates → a live preview of the card brands see.
// Results go into hidden fields: `name` (lines) and `${name}_rates` (JSON).
// Package name / price / turnaround are read from the surrounding form.

/* ── Format icons (static SVG, stroke = currentColor) ── */
const FORMAT_SVG: Record<string, string> = {
  reel: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M8 4l3 5M14 4l3 5"/><path d="M10.5 12.5v4l3.5-2z" fill="currentColor"/>',
  shorts: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M12.8 7.5L10 12.2h4l-2.8 4.6"/>',
  story: '<circle cx="12" cy="12" r="8.5" stroke-dasharray="3.2 2.4"/><circle cx="12" cy="12" r="4"/>',
  post: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><circle cx="9" cy="9" r="1.7"/><path d="M20.5 15.5l-5-5-9 9"/>',
  carousel: '<rect x="6.5" y="5" width="11" height="14" rx="2"/><path d="M3.5 7.5v9M20.5 7.5v9"/>',
  live: '<circle cx="12" cy="12" r="2.6" fill="currentColor"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2"/>',
  video: '<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor"/>',
  article: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 15.5h6M9 9h2"/>',
  thread: '<path d="M5 6h14M5 11h14M5 16h9"/><circle cx="18" cy="17.5" r="2"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M2.5 20c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5"/><circle cx="17.5" cy="8.5" r="2.6"/><path d="M15.8 13.6a5.7 5.7 0 0 1 5.7 5.6"/>',
  pin: '<path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.3"/>',
  spark: '<path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"/>',
};
function formatIcon(label: string): string {
  const l = label.toLowerCase();
  if (l.includes("short")) return "shorts";
  if (l.includes("reel")) return "reel";
  if (l.includes("story")) return "story";
  if (l.includes("carousel")) return "carousel";
  if (l.includes("live")) return "live";
  if (l.includes("integration")) return "link";
  if (l.includes("community")) return "chat";
  if (l.includes("collab")) return "users";
  if (l.includes("article")) return "article";
  if (l.includes("thread")) return "thread";
  if (l === "pin") return "pin";
  if (l.includes("video") || l.includes("spotlight")) return "video";
  if (l.includes("post")) return "post";
  return "spark";
}
function FormatIcon({ label, size = 18 }: { label: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      dangerouslySetInnerHTML={{ __html: FORMAT_SVG[formatIcon(label)] }}
    />
  );
}

const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const cleanLabel = (s: string) => s.replace(/[·×\n,()]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);

/** Reads the surrounding form's package name / price / turnaround as the creator types. */
function useFormFields(ref: RefObject<HTMLElement | null>, names: { name: string; price: string; turnaround: string }) {
  const [vals, setVals] = useState({ name: "", price: 0, turnaround: 0 });
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const read = () => {
      const get = (n: string) => (form.elements.namedItem(n) as HTMLInputElement | null)?.value ?? "";
      setVals({ name: get(names.name).trim(), price: Number(get(names.price)) || 0, turnaround: Number(get(names.turnaround)) || 0 });
    };
    const t = setTimeout(read, 0);
    form.addEventListener("input", read);
    return () => {
      clearTimeout(t);
      form.removeEventListener("input", read);
    };
  }, [ref, names.name, names.price, names.turnaround]);
  return vals;
}

export function DeliverablesBuilder({
  name = "deliverables",
  defaultValue,
  defaultRates,
  currency = "INR",
  suggestedPlatforms = [],
  fields = { name: "name", price: "price", turnaround: "turnaround_days" },
}: {
  name?: string;
  defaultValue?: string | null;
  defaultRates?: string | null;
  /** Currency code shown next to rates / prices (the creator's own). */
  currency?: string;
  /** Platforms the creator has connected — offered first. */
  suggestedPlatforms?: string[];
  /** Names of the surrounding form's inputs the preview reads. */
  fields?: { name: string; price: string; turnaround: string };
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<DeliverablesState>(() => parseDeliverables(defaultValue, defaultRates));
  const [active, setActive] = useState<string | null>(() => state.platforms[0] ?? null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [undo, setUndo] = useState<DeliverablesState | null>(null);
  const form = useFormFields(rootRef, fields);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  /* ── state helpers ── */
  const find = (platform: string, label: string) => state.items.find((i) => itemKey(i) === itemKey({ platform, label }));
  const patch = (key: string, p: Partial<DeliverableItem>) => setState((s) => ({ ...s, items: s.items.map((i) => (itemKey(i) === key ? { ...i, ...p } : i)) }));

  const setQty = (platform: string, label: string, qty: number, custom = false) =>
    setState((s) => {
      const key = itemKey({ platform, label });
      const next = Math.max(custom ? 1 : 0, Math.min(MAX_QTY, qty));
      const hit = s.items.find((i) => itemKey(i) === key);
      if (!hit) {
        if (next <= 0) return s;
        const opts = detailOptions(label);
        return { ...s, items: [...s.items, { platform, label, qty: next, custom, detail: opts?.options[1] ?? opts?.options[0] }] };
      }
      if (next === 0 && !hit.custom) return { ...s, items: s.items.filter((i) => itemKey(i) !== key) };
      return { ...s, items: s.items.map((i) => (itemKey(i) === key ? { ...i, qty: next } : i)) };
    });

  const removeItem = (key: string) => setState((s) => ({ ...s, items: s.items.filter((i) => itemKey(i) !== key) }));

  const addPlatform = (platform: string) => {
    setState((s) => (s.platforms.includes(platform) ? s : { ...s, platforms: [...s.platforms, platform] }));
    setActive(platform);
    setMenuOpen(false);
  };
  const removePlatform = (platform: string) => {
    const rest = state.platforms.filter((p) => p !== platform);
    setState((s) => ({ ...s, platforms: s.platforms.filter((p) => p !== platform), items: s.items.filter((i) => i.platform !== platform) }));
    if (active === platform) setActive(rest[0] ?? null);
  };

  const addCustom = (platform: string, raw: string) => {
    const label = cleanLabel(raw);
    if (!label) return;
    const hit = find(platform, label);
    if (hit) setQty(platform, hit.label, hit.qty + 1, !!hit.custom);
    else setState((s) => ({ ...s, items: [...s.items, { platform, label, qty: 1, custom: !formatsFor(platform).includes(label) }] }));
  };

  const toggleExtra = (e: string) => setState((s) => ({ ...s, extras: s.extras.includes(e) ? s.extras.filter((x) => x !== e) : [...s.extras, e] }));

  const applyTemplate = (t: (typeof DELIVERABLE_TEMPLATES)[number]) => {
    setUndo(state);
    const platforms = [...new Set(t.items.map((i) => i.platform))];
    setState((s) => ({ ...s, platforms, items: t.items.map((i) => ({ ...i })) }));
    setActive(platforms[0]);
  };
  const undoTemplate = () => {
    if (!undo) return;
    setState(undo);
    setActive(undo.platforms[0] ?? null);
    setUndo(null);
  };

  /* ── drag to reorder (and Alt+←/→ for keyboards) ── */
  const move = (from: string, to: string) =>
    setState((s) => {
      if (from === to) return s;
      const items = [...s.items];
      const fi = items.findIndex((i) => itemKey(i) === from);
      const [it] = items.splice(fi, 1);
      const ti = items.findIndex((i) => itemKey(i) === to);
      items.splice(ti < 0 ? items.length : ti + (fi <= ti ? 1 : 0), 0, it);
      return { ...s, items };
    });
  const counted = state.items.filter((i) => i.qty > 0);
  const onChipKey = (e: KeyboardEvent, key: string) => {
    if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    const idx = counted.findIndex((i) => itemKey(i) === key);
    const other = counted[idx + (e.key === "ArrowLeft" ? -1 : 1)];
    if (other) {
      if (e.key === "ArrowLeft") move(key, itemKey(other));
      else move(itemKey(other), key);
    }
  };

  /* ── totals ── */
  const total = counted.reduce((n, i) => n + i.qty, 0);
  const platformsUsed = [...new Set(counted.map((i) => i.platform))];
  const priced = counted.filter((i) => i.rate && i.rate > 0);
  const separate = priced.reduce((n, i) => n + (i.rate ?? 0) * i.qty, 0);
  const allPriced = counted.length > 0 && priced.length === counted.length;
  const saving = form.price > 0 && separate > form.price ? Math.round(((separate - form.price) / separate) * 100) : 0;
  const money = (n: number) => `${currency} ${nf.format(n)}`;

  const hints: string[] = [];
  if (!form.name) hints.push("Give the package a name brands will remember.");
  if (form.price > 0 && total === 0) hints.push("Add at least one deliverable so brands know what they get.");
  if (total > 0 && form.price <= 0) hints.push("Add a package price.");
  if (total > 0 && !form.turnaround) hints.push("Set a turnaround so brands can plan.");

  const suggested = DELIVERABLE_PLATFORMS.filter((p) => suggestedPlatforms.includes(p.name) && !state.platforms.includes(p.name));
  const remaining = DELIVERABLE_PLATFORMS.filter((p) => !state.platforms.includes(p.name));
  const activePlatform = active && state.platforms.includes(active) ? active : (state.platforms[0] ?? null);

  return (
    <div className="dlb" ref={rootRef}>
      <textarea hidden readOnly name={name} value={serializeDeliverables(state)} />
      <input type="hidden" name={`${name}_rates`} value={serializeRates(state)} />

      <div className="dlb-layout">
        <div className="dlb-main">
          {/* Templates */}
          <div className="dlb-templates">
            <span className="dlb-section-title">
              <Icon name="ai" size={13} /> Quick start
            </span>
            <div className="dlb-template-row">
              {DELIVERABLE_TEMPLATES.map((t) => (
                <button type="button" key={t.name} className="dlb-template" onClick={() => applyTemplate(t)}>
                  <b>{t.name}</b>
                  <small>{t.items.map((i) => `${i.label} × ${i.qty}`).join(" + ")}</small>
                  <em>{t.note}</em>
                </button>
              ))}
            </div>
            {undo && (
              <div className="dlb-undo" role="status">
                Template applied.
                <button type="button" onClick={undoTemplate}>
                  Undo
                </button>
                <button type="button" aria-label="Dismiss" onClick={() => setUndo(null)}>
                  <Icon name="close" size={11} />
                </button>
              </div>
            )}
          </div>

          {state.platforms.length === 0 ? (
            <div className="dlb-empty">
              <p>
                <b>Choose a platform</b> to add what this package includes.
              </p>
              {suggested.length > 0 && (
                <div className="dlb-suggest">
                  <span>Your accounts</span>
                  {suggested.map((p) => (
                    <button type="button" key={p.name} className="dlb-plat is-suggested" style={{ "--plat": p.color } as CSSProperties} onClick={() => addPlatform(p.name)}>
                      <PlatformBadge name={p.name} iconOnly />
                      <span>{p.name}</span>
                      <Icon name="plus" size={12} />
                    </button>
                  ))}
                </div>
              )}
              <div className="dlb-platforms">
                {DELIVERABLE_PLATFORMS.filter((p) => !suggestedPlatforms.includes(p.name)).map((p) => (
                  <button type="button" key={p.name} className="dlb-plat" style={{ "--plat": p.color } as CSSProperties} onClick={() => addPlatform(p.name)}>
                    <PlatformBadge name={p.name} iconOnly />
                    <span>{p.name}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="dlb-panel">
              {/* Platform tabs */}
              <div className="dlb-tabs" role="tablist" aria-label="Platforms">
                {state.platforms.map((p) => {
                  const n = state.items.filter((i) => i.platform === p).reduce((m, i) => m + i.qty, 0);
                  return (
                    <button
                      type="button"
                      role="tab"
                      key={p}
                      aria-selected={p === activePlatform}
                      className={`dlb-tab${p === activePlatform ? " is-active" : ""}`}
                      style={{ "--plat": platformColor(p) } as CSSProperties}
                      onClick={() => setActive(p)}
                    >
                      <PlatformBadge name={p} iconOnly />
                      <span>{p}</span>
                      {n > 0 && <b className="dlb-tab-count">{n}</b>}
                    </button>
                  );
                })}
                {remaining.length > 0 && (
                  <div className="dlb-add" ref={menuRef}>
                    <button type="button" className="dlb-tab dlb-tab-add" aria-expanded={menuOpen} aria-label="Add platform" onClick={() => setMenuOpen((o) => !o)}>
                      <Icon name="plus" size={13} /> Platform
                    </button>
                    {menuOpen && (
                      <div className="dlb-menu" role="menu">
                        {[...remaining].sort((a, b) => Number(suggestedPlatforms.includes(b.name)) - Number(suggestedPlatforms.includes(a.name))).map((p) => (
                          <button type="button" role="menuitem" key={p.name} onClick={() => addPlatform(p.name)}>
                            <PlatformBadge name={p.name} iconOnly />
                            <span>
                              {p.name}
                              {suggestedPlatforms.includes(p.name) && <em>Your account</em>}
                            </span>
                            {p.formats.length > 0 && <small>{p.formats.slice(0, 3).join(" · ")}</small>}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {activePlatform && (
                <PlatformTiles
                  key={activePlatform}
                  platform={activePlatform}
                  items={state.items.filter((i) => i.platform === activePlatform)}
                  currency={currency}
                  onQty={(label, q, custom) => setQty(activePlatform, label, q, custom)}
                  onPatch={patch}
                  onRemove={removeItem}
                  onCustom={(label) => addCustom(activePlatform, label)}
                  onRemovePlatform={() => removePlatform(activePlatform)}
                />
              )}
            </div>
          )}

          {/* Extras */}
          <div className="dlb-extras">
            <span className="dlb-section-title">
              <Icon name="shield" size={13} /> Usage rights &amp; extras
            </span>
            <div className="dlb-extra-row">
              {DELIVERABLE_EXTRAS.map((e) => {
                const on = state.extras.includes(e);
                return (
                  <button type="button" key={e} className={`dlb-extra${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => toggleExtra(e)}>
                    <Icon name={on ? "check" : "plus"} size={11} /> {e}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Summary */}
          {(counted.length > 0 || state.extras.length > 0) && (
            <div className="dlb-summary" aria-live="polite">
              <div className="dlb-summary-head">
                <span className="dlb-section-title">Package includes</span>
                {counted.length > 1 && <small>Drag to reorder · Alt + ← → on keyboard</small>}
              </div>
              <div className="dlb-chips">
                {counted.map((i, idx) => {
                  const key = itemKey(i);
                  return (
                    <span key={key} className="dlb-chip-wrap">
                      {idx > 0 && <span className="dlb-plus">+</span>}
                      <span
                        className={`dlb-chip${dragKey === key ? " is-dragging" : ""}`}
                        draggable
                        tabIndex={0}
                        title={`${i.platform} · ${i.label}`}
                        style={{ "--plat": platformColor(i.platform) } as CSSProperties}
                        onDragStart={(e: DragEvent) => {
                          setDragKey(key);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onDragEnd={() => setDragKey(null)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (dragKey) move(dragKey, key);
                          setDragKey(null);
                        }}
                        onKeyDown={(e) => onChipKey(e, key)}
                      >
                        <PlatformBadge name={i.platform} iconOnly />
                        {i.label.toLowerCase()} × {i.qty}
                        {i.detail && <i>({i.detail})</i>}
                      </span>
                    </span>
                  );
                })}
              </div>
              {state.extras.length > 0 && (
                <div className="dlb-chips dlb-chips-extra">
                  {state.extras.map((e) => (
                    <span key={e} className="dlb-chip is-extra">
                      <Icon name="check" size={11} /> {e}
                    </span>
                  ))}
                </div>
              )}
              <div className="dlb-breakdown">
                <span>
                  <b>{total}</b> deliverable{total === 1 ? "" : "s"}
                </span>
                <span>
                  <b>{platformsUsed.length}</b> platform{platformsUsed.length === 1 ? "" : "s"}
                </span>
                {form.turnaround > 0 && (
                  <span>
                    ~<b>{form.turnaround}</b> day{form.turnaround === 1 ? "" : "s"} delivery
                  </span>
                )}
              </div>
              {separate > 0 && (
                <div className="dlb-value">
                  <span>
                    {allPriced ? "Bought separately" : "Priced items separately"}: <s>{money(separate)}</s>
                  </span>
                  {form.price > 0 && (
                    <span>
                      Package: <b>{money(form.price)}</b>
                    </span>
                  )}
                  {saving > 0 && <em className="dlb-save">Save {saving}%</em>}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Live preview — what brands see */}
        <aside className="dlb-preview" aria-label="Brand preview">
          <span className="dlb-preview-tag">
            <Icon name="eye" size={12} /> Brand view
          </span>
          <div className="dlb-pcard">
            <div className="dlb-pcard-top">
              <h4>{form.name || "Untitled package"}</h4>
              <b>{form.price > 0 ? money(form.price) : "—"}</b>
            </div>
            <div className="dlb-pcard-meta">
              {form.turnaround > 0 && (
                <span>
                  <Icon name="clock" size={11} /> {form.turnaround} day delivery
                </span>
              )}
              {saving > 0 && <span className="dlb-save">Save {saving}%</span>}
            </div>
            {platformsUsed.length > 0 && (
              <div className="dlb-pcard-plats">
                {platformsUsed.map((p) => (
                  <span key={p} className="dlb-pcard-plat">
                    <PlatformBadge name={p} iconOnly />
                  </span>
                ))}
              </div>
            )}
            <div className="dlb-pcard-list">
              {counted.length === 0 && state.extras.length === 0 ? (
                <p className="dlb-pcard-empty">Deliverables you add appear here.</p>
              ) : (
                <>
                  {counted.map((i) => (
                    <div key={itemKey(i)} className="dlb-pcard-row" style={{ "--plat": platformColor(i.platform) } as CSSProperties}>
                      <span className="dlb-pcard-ic">
                        <FormatIcon label={i.label} size={14} />
                      </span>
                      <span>
                        {i.label}
                        {i.detail && <small> · {i.detail}</small>}
                      </span>
                      <b>× {i.qty}</b>
                    </div>
                  ))}
                  {state.extras.map((e) => (
                    <div key={e} className="dlb-pcard-row is-extra">
                      <span className="dlb-pcard-ic">
                        <Icon name="check" size={12} />
                      </span>
                      <span>{e}</span>
                    </div>
                  ))}
                </>
              )}
            </div>
            <div className="dlb-pcard-foot">
              {total} deliverable{total === 1 ? "" : "s"} · {platformsUsed.length} platform{platformsUsed.length === 1 ? "" : "s"}
            </div>
          </div>
          {hints.length > 0 && (
            <ul className="dlb-hints">
              {hints.map((h) => (
                <li key={h}>
                  <Icon name="info" size={12} /> {h}
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}

function PlatformTiles({
  platform,
  items,
  currency,
  onQty,
  onPatch,
  onRemove,
  onCustom,
  onRemovePlatform,
}: {
  platform: string;
  items: DeliverableItem[];
  currency: string;
  onQty: (label: string, qty: number, custom: boolean) => void;
  onPatch: (key: string, p: Partial<DeliverableItem>) => void;
  onRemove: (key: string) => void;
  onCustom: (label: string) => void;
  onRemovePlatform: () => void;
}) {
  const [adding, setAdding] = useState(platform === "Other" && items.length === 0);
  const [draft, setDraft] = useState("");
  const presets = formatsFor(platform);
  const rows: DeliverableItem[] = [
    ...presets.map((label) => items.find((i) => !i.custom && i.label.toLowerCase() === label.toLowerCase()) ?? { platform, label, qty: 0 }),
    ...items.filter((i) => i.custom || !presets.some((p) => p.toLowerCase() === i.label.toLowerCase())),
  ];
  const commit = () => {
    if (!draft.trim()) return;
    onCustom(draft);
    setDraft("");
    setAdding(false);
  };

  return (
    <div className="dlb-tiles-wrap" role="tabpanel" style={{ "--plat": platformColor(platform) } as CSSProperties}>
      <div className="dlb-tiles-head">
        <span>
          Choose <b>{platform}</b> formats and how many
        </span>
        <button type="button" className="dlb-remove" onClick={onRemovePlatform}>
          <Icon name="trash" size={12} /> Remove {platform}
        </button>
      </div>
      <div className="dlb-tiles">
        {rows.map((row) => {
          const key = itemKey(row);
          const on = row.qty > 0;
          const opts = detailOptions(row.label);
          return (
            <div key={key} className={`dlb-tile${on ? " is-on" : ""}`}>
              <div className="dlb-tile-top">
                <span className="dlb-tile-ic">
                  <FormatIcon label={row.label} />
                </span>
                <span className="dlb-tile-name">
                  {row.label}
                  {row.custom && <em>Custom</em>}
                </span>
                {(on || row.custom) && (
                  <button type="button" className="dlb-x" onClick={() => (row.custom ? onRemove(key) : onQty(row.label, 0, false))} aria-label={`Remove ${row.label}`} title="Remove">
                    <Icon name="close" size={11} />
                  </button>
                )}
              </div>
              <div className="dlb-counter">
                <button type="button" onClick={() => onQty(row.label, row.qty - 1, !!row.custom)} disabled={row.qty <= (row.custom ? 1 : 0)} aria-label={`Fewer ${row.label}`}>
                  −
                </button>
                <output key={row.qty} className="dlb-num" aria-label={`${row.label} count`}>
                  {row.qty}
                </output>
                <button type="button" onClick={() => onQty(row.label, row.qty + 1, !!row.custom)} disabled={row.qty >= MAX_QTY} aria-label={`More ${row.label}`}>
                  +
                </button>
              </div>
              {on && (
                <div className="dlb-tile-more">
                  {opts && (
                    <label>
                      <small>{opts.title}</small>
                      <select value={row.detail ?? ""} onChange={(e) => onPatch(key, { detail: e.target.value || undefined })}>
                        <option value="">Any</option>
                        {opts.options.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    <small title={`Price for one ${row.label}`}>Rate ({currency})</small>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      placeholder="Optional"
                      value={row.rate ?? ""}
                      onChange={(e) => onPatch(key, { rate: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)) })}
                    />
                  </label>
                </div>
              )}
            </div>
          );
        })}

        {adding ? (
          <div className="dlb-tile dlb-tile-custom">
            <small>Custom deliverable</small>
            <input
              autoFocus
              type="text"
              value={draft}
              maxLength={40}
              placeholder={platform === "Other" ? "e.g. UGC video, Event appearance" : "e.g. Giveaway, Unboxing"}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commit();
                } else if (e.key === "Escape") {
                  setAdding(false);
                  setDraft("");
                }
              }}
            />
            <div className="dlb-tile-custom-actions">
              <button type="button" className="btn btn-gold btn-sm" onClick={commit} disabled={!draft.trim()}>
                Add
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setAdding(false);
                  setDraft("");
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="dlb-tile dlb-tile-addcustom" onClick={() => setAdding(true)}>
            <Icon name="plus" size={16} />
            <span>Custom</span>
            <small>Your own deliverable</small>
          </button>
        )}
      </div>
    </div>
  );
}
