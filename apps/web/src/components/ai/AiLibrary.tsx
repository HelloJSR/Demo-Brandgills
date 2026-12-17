"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";
import { listAiMedia, setAiCreationsHidden } from "@/lib/actions/ai";
import type { AiHistoryItem, AiMediaPage, AiMediaQuery } from "@/lib/ai-studio";
import "@/app/ai-library.css";

// AI Tools → Library: every image and video the user made with AI, kept in their account
// until they delete it (writing isn't kept here). Pictures keep their own shape in full-width
// rows; filters and "Show older" ask the server for the next page, so years of creations stay
// quick. Design: public/zz-ai-library-v2.html.

type Kind = "image" | "video";
type Query = Required<Omit<AiMediaQuery, "offset">>;
const START: Query = { kind: "all", q: "", when: "any", sort: "new" };
const DAY = 86_400_000;
const GAP = 6;
const TOOL_NAME: Record<string, string> = { image: "Image", poster: "Poster", video: "Video" };
/** Shape (width / height) to use until the picture has loaded. */
const START_RATIO: Record<string, number> = { image: 1, poster: 0.8, video: 0.5625 };

const toolOf = (h: AiHistoryItem) => h.tool.split(".").pop() ?? "";
export const mediaKind = (h: AiHistoryItem): Kind => (toolOf(h) === "video" ? "video" : "image");
const toolName = (h: AiHistoryItem) => TOOL_NAME[toolOf(h)] ?? "Image";
const ready = (h: AiHistoryItem) => h.status === "success" && !!h.output && /^(https?:\/\/|data:image\/)/.test(h.output);
const titleOf = (h: AiHistoryItem) => (h.prompt ?? "").split(/\n/)[0].trim() || toolName(h);
const costOf = (h: AiHistoryItem) => (h.credits_used ? `${h.credits_used} credit${h.credits_used === 1 ? "" : "s"}` : "Included in your plan");
const longDate = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const monthLabel = (ym: string) => new Date(`${ym}-15T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;

function ago(iso: string): string {
  const d = (Date.now() - new Date(iso).getTime()) / DAY;
  if (d < 1 / 24) return "Just now";
  if (d < 1) {
    const h = Math.max(1, Math.round(d * 24));
    return `${h} hour${h > 1 ? "s" : ""} ago`;
  }
  if (d < 2) return "Yesterday";
  if (d < 7) return `${Math.floor(d)} days ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** Today / Yesterday / Earlier this week / Earlier this month, then by month. */
function groupOf(iso: string): string {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const s = start.getTime();
  const t = new Date(iso).getTime();
  if (t >= s) return "Today";
  if (t >= s - DAY) return "Yesterday";
  if (t >= s - 6 * DAY) return "Earlier this week";
  if (t >= new Date(start.getFullYear(), start.getMonth(), 1).getTime()) return "Earlier this month";
  return new Date(iso).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Saves a picture or video under a readable name; opens it in a new tab when the browser can't fetch it. */
export async function saveMedia(src: string, name: string): Promise<boolean> {
  try {
    const res = await fetch(src);
    if (!res.ok) throw new Error("download failed");
    const blob = await res.blob();
    const ext = (blob.type.split("/")[1] || "png").replace("jpeg", "jpg").replace(/\W.*/, "");
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 50) || "brandgills"}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch {
    window.open(src, "_blank", "noopener");
    return false;
  }
}

/** The picture of a creation: the image, a video's first frame, or "being made". */
function Thumb({ h, onSize }: { h: AiHistoryItem; onSize?: (w: number, ht: number, secs?: number) => void }) {
  if (!ready(h))
    return (
      <span className="alib-making">
        <span className="alib-spin" />
        <span>Making your video…</span>
      </span>
    );
  if (mediaKind(h) === "video")
    return (
      <video
        src={`${h.output}#t=0.1`}
        muted
        playsInline
        preload="metadata"
        onLoadedMetadata={(e) => onSize?.(e.currentTarget.videoWidth, e.currentTarget.videoHeight, e.currentTarget.duration)}
      />
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={h.output!} alt="" loading="lazy" onLoad={(e) => onSize?.(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} />;
}

/** The last few creations, for the AI home. */
export function RecentCreations({ items, onOpen, onAll }: { items: AiHistoryItem[]; onOpen: (id: string) => void; onAll: () => void }) {
  const list = items.slice(0, 6);
  if (!list.length) return null;
  return (
    <section className="alib-recent" aria-label="Recent creations">
      <div className="alib-recent-h">
        <b>Recent creations</b>
        <button type="button" onClick={onAll}>
          See all in Library
        </button>
      </div>
      <div className="alib-recent-row">
        {list.map((h) => (
          <button key={h.id} type="button" className="alib-rtile" title={titleOf(h)} onClick={() => onOpen(h.id)}>
            <Thumb h={h} />
            {mediaKind(h) === "video" && ready(h) && (
              <span className="alib-vid">
                <Icon name="play" size={10} />
              </span>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}

/** A small menu under a chip (When / Sort). */
function Menu({ label, icon, set, options, value, onPick }: { label: string; icon: ReactNode; set?: boolean; options: (["-"] | [string, string])[]; value: string; onPick: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div className="alib-menuwrap" ref={box}>
      <button type="button" className={`alib-chip${set ? " set" : ""}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {icon}
        <span>{label}</span>
        <Icon name="chevronDown" size={13} />
      </button>
      {open && (
        <div className="alib-menu" role="menu">
          {options.map((o, i) =>
            o[0] === "-" ? (
              <hr key={`s${i}`} />
            ) : (
              <button
                key={o[0]}
                type="button"
                role="menuitemradio"
                aria-checked={value === o[0]}
                className={value === o[0] ? "on" : ""}
                onClick={() => {
                  setOpen(false);
                  onPick(o[0]);
                }}
              >
                <span>{o[1]}</span>
                <Icon name="check" size={14} />
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

const SORT_ICON = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
    <path d="M7 4v16m0 0-3-3m3 3 3-3M17 20V4m0 0-3 3m3-3 3 3" />
  </svg>
);

/** Google Photos-style rows: each picture keeps its shape and every full row fills the width. */
function justify(list: AiHistoryItem[], ratioOf: (h: AiHistoryItem) => number, width: number): { items: AiHistoryItem[]; h: number }[] {
  if (width <= 0) return [];
  const target = width < 600 ? 150 : 210;
  const rows: { items: AiHistoryItem[]; h: number }[] = [];
  let row: AiHistoryItem[] = [];
  let sum = 0;
  for (const h of list) {
    row.push(h);
    sum += ratioOf(h);
    const ht = (width - GAP * (row.length - 1)) / sum;
    if (ht <= target) {
      rows.push({ items: row, h: ht });
      row = [];
      sum = 0;
    }
  }
  if (row.length) rows.push({ items: row, h: Math.min(target, (width - GAP * (row.length - 1)) / sum) });
  return rows;
}

export function AiLibrary({
  initial,
  openId,
  onBack,
  onMakeSimilar,
  onChanged,
  renderPending,
}: {
  initial: AiMediaPage;
  /** Open this creation in the viewer straight away (from the AI home's recent row). */
  openId?: string | null;
  onBack: () => void;
  onMakeSimilar: (h: AiHistoryItem) => void;
  /** After a delete or undo, so the rest of the page catches up. */
  onChanged: () => void;
  /** A video still being made, shown in the viewer. */
  renderPending: (id: string) => ReactNode;
}) {
  const [query, setQuery] = useState<Query>(START);
  const [text, setText] = useState("");
  const [items, setItems] = useState(initial.items);
  const [more, setMore] = useState(initial.more);
  const [counts, setCounts] = useState(initial.counts);
  const [months, setMonths] = useState(initial.months);
  const [loading, setLoading] = useState(false);
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [openAt, setOpenAt] = useState<string | null>(openId && initial.items.some((h) => h.id === openId) ? openId : null);
  const [info, setInfo] = useState(true);
  const [confirm, setConfirm] = useState<string[] | null>(null);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [sizes, setSizes] = useState<Record<string, { w: number; h: number; secs?: number }>>({});
  const [width, setWidth] = useState(0);
  const seq = useRef(0);
  const body = useRef<HTMLDivElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const total = counts.image + counts.video;
  const active = !!query.q || query.when !== "any";
  /** The Images or Videos tab when there are none at all. */
  const none = query.kind !== "all" && counts[query.kind] === 0 ? query.kind : null;
  const open = openAt ? (items.find((h) => h.id === openAt) ?? null) : null;
  const openIndex = open ? items.indexOf(open) : -1;
  const whenLabel = query.when === "any" ? "Any time" : query.when === "7" ? "Last 7 days" : query.when === "30" ? "Last 30 days" : monthLabel(query.when);
  const ratioOf = (h: AiHistoryItem) => {
    const s = sizes[h.id];
    return s && s.w > 0 && s.h > 0 ? Math.min(3, Math.max(0.33, s.w / s.h)) : (START_RATIO[toolOf(h)] ?? 1);
  };

  // The rows are laid out for the width they have.
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const measure = () => setWidth(Math.floor(el.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  function say(t: string, undo?: () => void) {
    setToast({ text: t, undo });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), undo ? 6000 : 2600);
  }
  const sized = (id: string) => (w: number, h: number, secs?: number) => {
    if (!(w > 0 && h > 0)) return;
    setSizes((s) => (s[id] && s[id].w === w && s[id].h === h && s[id].secs === secs ? s : { ...s, [id]: { w, h, secs: Number.isFinite(secs) ? secs : undefined } }));
  };

  async function load(q: Query, offset = 0) {
    const n = ++seq.current;
    setLoading(true);
    const res = await listAiMedia({ ...q, offset }).catch(() => null);
    if (n !== seq.current) return;
    setLoading(false);
    if (!res) return say("Couldn't reach BrandGills — try again.");
    setItems((cur) => (offset ? [...cur, ...res.items.filter((h) => !cur.some((c) => c.id === h.id))] : res.items));
    setMore(res.more);
    if (!offset) {
      setCounts(res.counts);
      setMonths(res.months);
    }
  }
  function change(patch: Partial<Query>) {
    const next = { ...query, ...patch };
    setQuery(next);
    setPicked(new Set());
    void load(next);
  }
  function search(v: string) {
    setText(v);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => change({ q: v.trim() }), 300);
  }
  function clearFilters() {
    clearTimeout(searchTimer.current);
    setText("");
    change(START);
  }
  function stopSelecting() {
    setSelecting(false);
    setPicked(new Set());
  }

  async function remove(ids: string[]) {
    setConfirm(null);
    const gone = items.filter((h) => ids.includes(h.id));
    const res = await setAiCreationsHidden(ids, true).catch(() => ({ error: "Couldn't reach BrandGills — try again." }));
    if ("error" in res) return say(res.error);
    // In the viewer, move on to the next creation.
    if (openAt && ids.includes(openAt)) {
      const rest = items.filter((h) => !ids.includes(h.id));
      setOpenAt(rest[Math.min(openIndex, rest.length - 1)]?.id ?? null);
    }
    setItems((cur) => cur.filter((h) => !ids.includes(h.id)));
    setCounts((c) => ({ image: c.image - gone.filter((h) => mediaKind(h) === "image").length, video: c.video - gone.filter((h) => mediaKind(h) === "video").length }));
    stopSelecting();
    onChanged();
    say(ids.length === 1 ? "Deleted" : `${ids.length} deleted`, async () => {
      const back = await setAiCreationsHidden(ids, false).catch(() => ({ error: "Couldn't reach BrandGills — try again." }));
      if ("error" in back) return say(back.error);
      await load(query);
      onChanged();
      say("Restored");
    });
  }

  async function download(list: AiHistoryItem[]) {
    const ok = list.filter(ready);
    if (!ok.length) return;
    say(ok.length === 1 ? "Downloading…" : `Downloading ${ok.length} files…`);
    for (const h of ok) await saveMedia(h.output!, titleOf(h));
  }

  function step(d: number) {
    const next = items[openIndex + d];
    if (next) setOpenAt(next.id);
  }
  function togglePick(id: string) {
    setSelecting(true);
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }
  const tap = (h: AiHistoryItem) => (selecting ? togglePick(h.id) : setOpenAt(h.id));

  // Keys: Esc closes (dialog, viewer, then selection), ← → move in the viewer, i shows details.
  const keys = useRef({ step, stopSelecting, selecting, open: !!open, confirm: !!confirm });
  useEffect(() => {
    keys.current = { step, stopSelecting, selecting, open: !!open, confirm: !!confirm };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = keys.current;
      const typing = /^(INPUT|TEXTAREA|SELECT|VIDEO)$/.test((e.target as HTMLElement | null)?.tagName ?? "");
      if (e.key === "Escape") {
        if (k.confirm) setConfirm(null);
        else if (k.open) setOpenAt(null);
        else if (k.selecting) k.stopSelecting();
        return;
      }
      if (!k.open || k.confirm || typing) return;
      if (e.key === "ArrowLeft") k.step(-1);
      if (e.key === "ArrowRight") k.step(1);
      if (e.key === "i") setInfo((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // No page scroll behind the viewer.
  useEffect(() => {
    if (!openAt) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [openAt]);

  const groups = useMemo(() => {
    const out: { label: string; items: AiHistoryItem[] }[] = [];
    for (const h of items) {
      const label = groupOf(h.created_at);
      const g = out[out.length - 1];
      if (g?.label === label) g.items.push(h);
      else out.push({ label, items: [h] });
    }
    return out;
  }, [items]);

  const strip = useMemo(() => {
    if (openIndex < 0) return [];
    const from = Math.max(0, Math.min(openIndex - 6, items.length - 13));
    return items.slice(from, from + 13);
  }, [items, openIndex]);

  const openSize = open ? sizes[open.id] : undefined;
  const openRatio = open ? ratioOf(open) : 1;

  return (
    <div className="alib">
      <button type="button" className="alib-crumb" onClick={onBack}>
        <Icon name="chevronLeft" size={14} /> AI home
      </button>
      <div className="alib-head">
        <h1>Library</h1>
        <span className="alib-count">
          {counts.image} image{counts.image === 1 ? "" : "s"} · {counts.video} video{counts.video === 1 ? "" : "s"}
        </span>
        <span className="alib-sp" />
        {total > 0 && (
          <label className="alib-search">
            <Icon name="search" size={15} />
            <input ref={searchBox} type="search" value={text} onChange={(e) => search(e.target.value)} placeholder="Search by what you asked for" aria-label="Search by what you asked for" />
            {text && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  search("");
                  searchBox.current?.focus();
                }}
              >
                <Icon name="close" size={13} />
              </button>
            )}
          </label>
        )}
      </div>

      {total > 0 && (
        <div className="alib-bar">
          <div className="alib-tabs" role="tablist" aria-label="Type">
            {(
              [
                ["all", "All", total],
                ["image", "Images", counts.image],
                ["video", "Videos", counts.video],
              ] as const
            ).map(([k, l, n]) => (
              <button key={k} type="button" role="tab" aria-selected={query.kind === k} className={query.kind === k ? "on" : ""} onClick={() => change({ kind: k })}>
                {l} <small>{n}</small>
              </button>
            ))}
          </div>
          <span className="alib-sp" />
          <Menu
            label={whenLabel}
            icon={<Icon name="calendar" size={14} />}
            set={query.when !== "any"}
            value={query.when}
            onPick={(v) => change({ when: v })}
            options={[["any", "Any time"], ["7", "Last 7 days"], ["30", "Last 30 days"], ...(months.length ? ([["-"]] as ["-"][]) : []), ...months.map((m) => [m, monthLabel(m)] as [string, string])]}
          />
          <div className="alib-sort">
            <Menu
              label={query.sort === "old" ? "Oldest first" : "Newest first"}
              icon={SORT_ICON}
              value={query.sort}
              onPick={(v) => change({ sort: v === "old" ? "old" : "new" })}
              options={[
                ["new", "Newest first"],
                ["old", "Oldest first"],
              ]}
            />
          </div>
          <button type="button" className="alib-chip" onClick={() => (selecting ? stopSelecting() : setSelecting(true))}>
            {selecting ? "Cancel" : "Select"}
          </button>
          <span className="alib-views">
            <button type="button" className={layout === "grid" ? "on" : ""} aria-pressed={layout === "grid"} aria-label="Grid" title="Grid" onClick={() => setLayout("grid")}>
              <Icon name="grid" size={15} />
            </button>
            <button type="button" className={layout === "list" ? "on" : ""} aria-pressed={layout === "list"} aria-label="List" title="List" onClick={() => setLayout("list")}>
              <Icon name="list" size={15} />
            </button>
          </span>
        </div>
      )}

      {active && items.length > 0 && (
        <p className="alib-note">
          {items.length}
          {more ? "+" : ""} result{items.length === 1 && !more ? "" : "s"}
          {query.q ? ` for “${query.q}”` : ""}
          {query.when !== "any" ? ` · ${whenLabel}` : ""}{" "}
          <button type="button" onClick={clearFilters}>
            Clear
          </button>
        </p>
      )}

      <div ref={body} className={`alib-body${loading ? " loading" : ""}${selecting ? " selecting" : ""}`} aria-busy={loading}>
        {items.length === 0 ? (
          <div className="alib-empty">
            <span>
              <Icon name="image" size={24} />
            </span>
            <b>{none ? `No ${none}s yet` : total && active ? "Nothing matches" : "Nothing here yet"}</b>
            <p>{none ? `${none === "video" ? "Videos" : "Images"} you make with AI show up here.` : total && active ? "Try another word or date." : "Images and videos you make with AI show up here."}</p>
            {total && active && !none ? (
              <button type="button" className="alib-btn" onClick={clearFilters}>
                Clear filters
              </button>
            ) : (
              <button type="button" className="alib-btn main" onClick={onBack}>
                {none === "video" ? "Make a video" : "Make an image"}
              </button>
            )}
          </div>
        ) : (
          groups.map((g) => (
            <section key={g.label} className="alib-group">
              <h2>
                {g.label}
                <small>{g.items.length}</small>
              </h2>
              {layout === "grid" ? (
                <div className="alib-rows">
                  {justify(g.items, ratioOf, width).map((r, ri) => (
                    <div key={ri} className="alib-row">
                      {r.items.map((h) => (
                        <div
                          key={h.id}
                          role="button"
                          tabIndex={0}
                          aria-label={titleOf(h)}
                          aria-pressed={selecting ? picked.has(h.id) : undefined}
                          className={`alib-tile${picked.has(h.id) ? " picked" : ""}`}
                          style={{ width: Math.floor(ratioOf(h) * r.h), height: Math.floor(r.h) }}
                          onClick={() => tap(h)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              tap(h);
                            }
                          }}
                        >
                          <span className="alib-art">
                            <Thumb h={h} onSize={sized(h.id)} />
                          </span>
                          <button
                            type="button"
                            className="alib-pick"
                            aria-label={picked.has(h.id) ? "Unselect" : "Select"}
                            onClick={(e) => {
                              e.stopPropagation();
                              togglePick(h.id);
                            }}
                          >
                            <Icon name="check" size={13} />
                          </button>
                          {ready(h) && (
                            <>
                              <button
                                type="button"
                                className="alib-dl"
                                aria-label="Download"
                                title="Download"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void download([h]);
                                }}
                              >
                                <Icon name="download" size={14} />
                              </button>
                              {mediaKind(h) === "video" && (
                                <span className="alib-vid">
                                  <Icon name="play" size={10} />
                                  {sizes[h.id]?.secs ? clock(sizes[h.id].secs!) : "Video"}
                                </span>
                              )}
                              <span className="alib-label">
                                <b>{titleOf(h)}</b>
                                <span>{ago(h.created_at)}</span>
                              </span>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="alib-table">
                  <div className="alib-thead">
                    <span />
                    <span />
                    <span>What you asked for</span>
                    <span>Type</span>
                    <span className="c-date">Made on</span>
                    <span className="c-cost">Cost</span>
                  </div>
                  {g.items.map((h) => (
                    <div
                      key={h.id}
                      role="button"
                      tabIndex={0}
                      aria-pressed={selecting ? picked.has(h.id) : undefined}
                      className={`alib-trow${picked.has(h.id) ? " picked" : ""}`}
                      onClick={() => tap(h)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          tap(h);
                        }
                      }}
                    >
                      <button
                        type="button"
                        className="alib-cb"
                        aria-label={picked.has(h.id) ? "Unselect" : "Select"}
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePick(h.id);
                        }}
                      >
                        <Icon name="check" size={12} />
                      </button>
                      <span className="alib-mini">
                        <Thumb h={h} onSize={sized(h.id)} />
                      </span>
                      <b>{h.prompt || titleOf(h)}</b>
                      <span className="alib-dim">
                        {toolName(h)}
                        {mediaKind(h) === "video" && sizes[h.id]?.secs ? ` · ${clock(sizes[h.id].secs!)}` : ""}
                        {h.status === "pending" ? " · Making…" : ""}
                      </span>
                      <span className="alib-dim c-date">{longDate(h.created_at)}</span>
                      <span className="alib-dim c-cost">{h.credits_used ? `${h.credits_used} credits` : "Included"}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))
        )}
        {more && (
          <div className="alib-more">
            <button type="button" className="alib-btn" disabled={loading} onClick={() => void load(query, items.length)}>
              {loading ? "Loading…" : "Show older"}
            </button>
          </div>
        )}
      </div>

      <p className="alib-keep">
        <Icon name="shield" size={14} /> Kept in your account until you delete it, on any device you sign in from.
      </p>

      {selecting && (
        <div className="alib-selbar" role="toolbar" aria-label="Selected creations">
          <b>{picked.size ? `${picked.size} selected` : "Tap pictures to select"}</b>
          <button type="button" onClick={() => setPicked(new Set(items.map((h) => h.id)))}>
            Select all
          </button>
          <span className="alib-sep" />
          <button type="button" disabled={!picked.size} onClick={() => void download(items.filter((h) => picked.has(h.id)))}>
            <Icon name="download" size={15} /> Download
          </button>
          <button type="button" className="del" disabled={!picked.size} onClick={() => setConfirm(Array.from(picked))}>
            <Icon name="trash" size={15} /> Delete
          </button>
          <span className="alib-sep" />
          <button type="button" aria-label="Cancel selection" onClick={stopSelecting}>
            <Icon name="close" size={15} />
          </button>
        </div>
      )}

      {open && (
        <div className="alib-viewer" role="dialog" aria-modal="true" aria-label={titleOf(open)}>
          <div className="alib-v-main">
            <div className="alib-v-top">
              <button type="button" className="alib-vi" aria-label="Close" title="Close (Esc)" onClick={() => setOpenAt(null)}>
                <Icon name="close" size={17} />
              </button>
              <div className="alib-v-title">
                {titleOf(open)}
                <small>
                  {openIndex + 1} of {items.length}
                </small>
              </div>
              <button type="button" className="alib-vb hide-sm" onClick={() => onMakeSimilar(open)}>
                <Icon name="ai" size={15} /> Make similar
              </button>
              <button type="button" className="alib-vb main" disabled={!ready(open)} onClick={() => void download([open])}>
                <Icon name="download" size={15} /> Download
              </button>
              <button type="button" className={`alib-vi${info ? " on" : ""}`} aria-label="Details" aria-pressed={info} title="Details (i)" onClick={() => setInfo((v) => !v)}>
                <Icon name="info" size={17} />
              </button>
            </div>
            <div className="alib-v-stage" style={{ ["--r" as string]: openRatio }}>
              {!ready(open) ? (
                <div className="alib-v-pending">{renderPending(open.id)}</div>
              ) : mediaKind(open) === "video" ? (
                <video key={open.id} className="alib-v-art" src={open.output!} controls playsInline onLoadedMetadata={(e) => sized(open.id)(e.currentTarget.videoWidth, e.currentTarget.videoHeight, e.currentTarget.duration)} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={open.id} className="alib-v-art" src={open.output!} alt={titleOf(open)} onLoad={(e) => sized(open.id)(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} />
              )}
              <button type="button" className="alib-v-nav prev" aria-label="Previous" disabled={openIndex <= 0} onClick={() => step(-1)}>
                <Icon name="chevronLeft" size={18} />
              </button>
              <button type="button" className="alib-v-nav next" aria-label="Next" disabled={openIndex >= items.length - 1} onClick={() => step(1)}>
                <Icon name="chevronRight" size={18} />
              </button>
            </div>
            <div className="alib-strip">
              {strip.map((h) => (
                <button key={h.id} type="button" className={h.id === open.id ? "on" : ""} aria-label={titleOf(h)} aria-current={h.id === open.id} onClick={() => setOpenAt(h.id)}>
                  <Thumb h={h} />
                  {mediaKind(h) === "video" && (
                    <span className="alib-sv">
                      <Icon name="play" size={8} />
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
          {info && (
            <aside className="alib-v-info">
              <header>
                <b>Details</b>
                <button type="button" className="alib-vi" aria-label="Hide details" onClick={() => setInfo(false)}>
                  <Icon name="close" size={16} />
                </button>
              </header>
              <div className="alib-v-body">
                <h4>
                  What you asked for
                  <button type="button" onClick={async () => say((await copyText(open.prompt ?? "")) ? "Prompt copied" : "Couldn't copy")}>
                    Copy
                  </button>
                </h4>
                <p className="alib-v-prompt">{open.prompt || "—"}</p>
                <ul className="alib-facts">
                  <li>
                    <span>Type</span>
                    {toolName(open)}
                  </li>
                  <li>
                    <span>Made on</span>
                    {longDate(open.created_at)}
                  </li>
                  {openSize && (
                    <li>
                      <span>Size</span>
                      {openSize.w} × {openSize.h}
                    </li>
                  )}
                  {mediaKind(open) === "video" && openSize?.secs ? (
                    <li>
                      <span>Length</span>
                      {clock(openSize.secs)}
                    </li>
                  ) : null}
                  <li>
                    <span>Cost</span>
                    {costOf(open)}
                  </li>
                </ul>
                <button type="button" className="alib-v-del" onClick={() => setConfirm([open.id])}>
                  <Icon name="trash" size={15} /> Delete from Library
                </button>
              </div>
            </aside>
          )}
        </div>
      )}

      {confirm && (
        <div className="alib-scrim" onClick={(e) => e.target === e.currentTarget && setConfirm(null)}>
          <div className="alib-dialog" role="alertdialog" aria-modal="true" aria-labelledby="alib-confirm-h">
            <h3 id="alib-confirm-h">{confirm.length === 1 ? "Delete this from your Library?" : `Delete ${confirm.length} items?`}</h3>
            <p>{confirm.length === 1 ? "It" : "They"} will be removed on every device. Credits already used aren&apos;t refunded.</p>
            <div>
              <button type="button" className="alib-btn" onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button type="button" className="alib-btn red" onClick={() => void remove(confirm)}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className={`alib-toast${selecting ? " up" : ""}`} role="status">
          <span>{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                const u = toast.undo!;
                setToast(null);
                u();
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
