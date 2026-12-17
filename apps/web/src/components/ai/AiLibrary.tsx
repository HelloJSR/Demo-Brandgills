"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";
import { listAiMedia, setAiCreationsHidden } from "@/lib/actions/ai";
import type { AiHistoryItem, AiMediaPage, AiMediaQuery } from "@/lib/ai-studio";
import "@/app/ai-library.css";

// AI Tools → Library: every image and video the user made with AI, kept in their account
// until they delete it (writing isn't kept here). Filters and "Show older" ask the server
// for the next page, so years of creations stay quick. Design: public/zz-ai-library.html.

type Kind = "image" | "video";
type Query = Required<Omit<AiMediaQuery, "offset">>;
const START: Query = { kind: "all", q: "", when: "any", sort: "new" };
const DAY = 86_400_000;
const TOOL_NAME: Record<string, string> = { image: "Image", poster: "Poster", video: "Video" };

export const mediaKind = (h: AiHistoryItem): Kind => (h.tool.split(".").pop() === "video" ? "video" : "image");
const toolName = (h: AiHistoryItem) => TOOL_NAME[h.tool.split(".").pop() ?? ""] ?? "Image";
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
function Thumb({ h, onLength }: { h: AiHistoryItem; onLength?: (s: number) => void }) {
  if (!ready(h))
    return (
      <span className="alib-ph">
        <Icon name="video" size={22} />
      </span>
    );
  if (mediaKind(h) === "video")
    return <video src={`${h.output}#t=0.1`} muted playsInline preload="metadata" onLoadedMetadata={(e) => onLength?.(e.currentTarget.duration)} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={h.output!} alt="" loading="lazy" />;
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
          <button key={h.id} type="button" className="alib-tile" title={titleOf(h)} onClick={() => onOpen(h.id)}>
            <span className="alib-th">
              <Thumb h={h} />
              {mediaKind(h) === "video" && <Badge h={h} />}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function Badge({ h, length }: { h: AiHistoryItem; length?: number }) {
  if (h.status === "pending")
    return (
      <span className="alib-badge">
        <span className="alib-spin" /> Making…
      </span>
    );
  return (
    <span className="alib-badge">
      <Icon name="play" size={10} />
      {length ? clock(length) : "Video"}
    </span>
  );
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
  const [confirm, setConfirm] = useState<string[] | null>(null);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [lengths, setLengths] = useState<Record<string, number>>({});
  const seq = useRef(0);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const total = counts.image + counts.video;
  const filtered = query.kind !== "all" || !!query.q || query.when !== "any";
  /** The Images or Videos tab when there are none at all. */
  const none = query.kind !== "all" && counts[query.kind] === 0 ? query.kind : null;
  const open = openAt ? items.find((h) => h.id === openAt) ?? null : null;
  const openIndex = open ? items.indexOf(open) : -1;

  function say(t: string, undo?: () => void) {
    setToast({ text: t, undo });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), undo ? 6000 : 2600);
  }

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
    setText("");
    change(START);
  }

  async function remove(ids: string[]) {
    setConfirm(null);
    const gone = items.filter((h) => ids.includes(h.id));
    const res = await setAiCreationsHidden(ids, true).catch(() => ({ error: "Couldn't reach BrandGills — try again." }));
    if ("error" in res) return say(res.error);
    setItems((cur) => cur.filter((h) => !ids.includes(h.id)));
    setCounts((c) => ({ image: c.image - gone.filter((h) => mediaKind(h) === "image").length, video: c.video - gone.filter((h) => mediaKind(h) === "video").length }));
    setPicked(new Set());
    if (openAt && ids.includes(openAt)) setOpenAt(null);
    if (selecting && ids.length > 1) setSelecting(false);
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

  // Viewer keys: Esc closes, ← → move between creations.
  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
  });
  useEffect(() => {
    if (!openAt && !confirm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (confirm) setConfirm(null);
        else setOpenAt(null);
      } else if (!confirm && (e.target as HTMLElement | null)?.tagName !== "VIDEO") {
        if (e.key === "ArrowLeft") stepRef.current(-1);
        if (e.key === "ArrowRight") stepRef.current(1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openAt, confirm]);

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

  function pick(id: string) {
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }
  const tap = (h: AiHistoryItem) => (selecting ? pick(h.id) : setOpenAt(h.id));
  const lengthOf = (id: string) => (s: number) => Number.isFinite(s) && s > 0 && setLengths((l) => (l[id] === s ? l : { ...l, [id]: s }));

  return (
    <div className="alib">
      <button type="button" className="alib-back" onClick={onBack}>
        <Icon name="chevronLeft" size={14} /> AI home
      </button>
      <div className="alib-head">
        <div>
          <h1>Library</h1>
          <p>
            {counts.image} image{counts.image === 1 ? "" : "s"} · {counts.video} video{counts.video === 1 ? "" : "s"}
          </p>
        </div>
        {total > 0 && (
          <button
            type="button"
            className="alib-btn"
            onClick={() => {
              setSelecting((s) => !s);
              setPicked(new Set());
            }}
          >
            {selecting ? "Done" : "Select"}
          </button>
        )}
      </div>

      {total > 0 && (
        <div className="alib-tools">
          <div className="alib-seg" role="tablist" aria-label="Type">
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
          <label className="alib-search">
            <Icon name="search" size={14} />
            <input type="search" value={text} onChange={(e) => search(e.target.value)} placeholder="Search by what you asked for" aria-label="Search by what you asked for" />
          </label>
          <select className="alib-sel" value={query.when} onChange={(e) => change({ when: e.target.value })} aria-label="When">
            <option value="any">Any time</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
          <select className="alib-sel" value={query.sort} onChange={(e) => change({ sort: e.target.value === "old" ? "old" : "new" })} aria-label="Sort">
            <option value="new">Newest first</option>
            <option value="old">Oldest first</option>
          </select>
          <span className="alib-sp" />
          <div className="alib-view" role="group" aria-label="Layout">
            <button type="button" className={layout === "grid" ? "on" : ""} aria-pressed={layout === "grid"} aria-label="Grid" title="Grid" onClick={() => setLayout("grid")}>
              <Icon name="grid" size={15} />
            </button>
            <button type="button" className={layout === "list" ? "on" : ""} aria-pressed={layout === "list"} aria-label="List" title="List" onClick={() => setLayout("list")}>
              <Icon name="list" size={15} />
            </button>
          </div>
        </div>
      )}

      {selecting && (
        <div className="alib-selbar">
          <b>{picked.size} selected</b>
          <button type="button" className="alib-btn" onClick={() => setPicked(new Set(items.map((h) => h.id)))}>
            Select all shown
          </button>
          <button type="button" className="alib-btn" disabled={!picked.size} onClick={() => void download(items.filter((h) => picked.has(h.id)))}>
            <Icon name="download" size={14} /> Download
          </button>
          <button type="button" className="alib-btn danger" disabled={!picked.size} onClick={() => setConfirm(Array.from(picked))}>
            <Icon name="trash" size={14} /> Delete
          </button>
          <button
            type="button"
            className="alib-btn"
            onClick={() => {
              setSelecting(false);
              setPicked(new Set());
            }}
          >
            Cancel
          </button>
        </div>
      )}

      <div className={`alib-body${loading ? " loading" : ""}`} aria-busy={loading}>
        {items.length === 0 ? (
          <div className="alib-empty">
            <span>
              <Icon name="image" size={24} />
            </span>
            <b>{none ? `No ${none}s yet` : filtered ? "Nothing matches" : "Nothing here yet"}</b>
            <p>{none ? `${none === "video" ? "Videos" : "Images"} you make with AI show up here.` : filtered ? "Try another word or date." : "Images and videos you make with AI show up here."}</p>
            {filtered && !none ? (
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
                {g.label} <small>{g.items.length}</small>
              </h2>
              {layout === "grid" ? (
                <div className={`alib-grid${selecting ? " selecting" : ""}`}>
                  {g.items.map((h) => (
                    <button key={h.id} type="button" className={`alib-tile${picked.has(h.id) ? " picked" : ""}`} aria-pressed={selecting ? picked.has(h.id) : undefined} onClick={() => tap(h)}>
                      <span className="alib-th">
                        <Thumb h={h} onLength={lengthOf(h.id)} />
                        {mediaKind(h) === "video" && <Badge h={h} length={lengths[h.id]} />}
                        <span className="alib-check" aria-hidden>
                          <Icon name="check" size={13} />
                        </span>
                      </span>
                      <span className="alib-meta">
                        <b>{titleOf(h)}</b>
                        <span>
                          {toolName(h)} · {ago(h.created_at)}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className={`alib-list${selecting ? " selecting" : ""}`}>
                  {g.items.map((h) => (
                    <button key={h.id} type="button" className={`alib-row${picked.has(h.id) ? " picked" : ""}`} aria-pressed={selecting ? picked.has(h.id) : undefined} onClick={() => tap(h)}>
                      <span className="alib-rcheck" aria-hidden>
                        <Icon name="check" size={12} />
                      </span>
                      <span className="alib-mini">
                        <Thumb h={h} onLength={lengthOf(h.id)} />
                      </span>
                      <span className="alib-rt">
                        <b>{titleOf(h)}</b>
                        <small>{h.prompt}</small>
                      </span>
                      <small className="alib-rk">
                        {toolName(h)}
                        {mediaKind(h) === "video" && lengths[h.id] ? ` · ${clock(lengths[h.id])}` : ""}
                        {h.status === "pending" ? " · Making…" : ""}
                      </small>
                      <small>{longDate(h.created_at)}</small>
                      <small className="alib-rc">{h.credits_used ? `${h.credits_used} credits` : "Included"}</small>
                    </button>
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
        <Icon name="shield" size={14} /> Every image and video you make is kept in your account until you delete it, on any device you sign in from.
      </p>

      {open && (
        <div className="alib-overlay" onClick={(e) => e.target === e.currentTarget && setOpenAt(null)}>
          <div className="alib-viewer" role="dialog" aria-modal="true" aria-label={titleOf(open)}>
            <div className="alib-stage">
              {!ready(open) ? (
                <div className="alib-pending">{renderPending(open.id)}</div>
              ) : mediaKind(open) === "video" ? (
                <video key={open.id} src={open.output!} controls playsInline onLoadedMetadata={(e) => lengthOf(open.id)(e.currentTarget.duration)} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={open.id} src={open.output!} alt={titleOf(open)} />
              )}
              <button type="button" className="alib-nav prev" aria-label="Previous" disabled={openIndex <= 0} onClick={() => step(-1)}>
                <Icon name="chevronLeft" size={18} />
              </button>
              <button type="button" className="alib-nav next" aria-label="Next" disabled={openIndex >= items.length - 1} onClick={() => step(1)}>
                <Icon name="chevronRight" size={18} />
              </button>
            </div>
            <div className="alib-side">
              <div className="alib-side-h">
                <Icon name={mediaKind(open) === "video" ? "video" : "image"} size={16} />
                <b>{toolName(open)}</b>
                <span>
                  {openIndex + 1} of {items.length}
                </span>
                <button type="button" className="alib-x" aria-label="Close" onClick={() => setOpenAt(null)}>
                  <Icon name="close" size={16} />
                </button>
              </div>
              <div className="alib-side-b">
                <dl>
                  <dt>Made on</dt>
                  <dd>{longDate(open.created_at)}</dd>
                  {mediaKind(open) === "video" && lengths[open.id] ? (
                    <>
                      <dt>Length</dt>
                      <dd>{clock(lengths[open.id])}</dd>
                    </>
                  ) : null}
                  <dt>Cost</dt>
                  <dd>{costOf(open)}</dd>
                </dl>
                <div className="alib-label">
                  What you asked for
                  <button type="button" onClick={async () => say((await copyText(open.prompt ?? "")) ? "Prompt copied" : "Couldn't copy")}>
                    Copy
                  </button>
                </div>
                <p className="alib-prompt">{open.prompt || "—"}</p>
              </div>
              <div className="alib-side-f">
                <button type="button" className="alib-btn main wide" disabled={!ready(open)} onClick={() => void download([open])}>
                  <Icon name="download" size={14} /> Download {mediaKind(open) === "video" ? "video" : "image"}
                </button>
                <button type="button" className="alib-btn" onClick={() => onMakeSimilar(open)}>
                  Make similar
                </button>
                <button type="button" className="alib-btn danger" onClick={() => setConfirm([open.id])}>
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {confirm && (
        <div className="alib-overlay top" onClick={(e) => e.target === e.currentTarget && setConfirm(null)}>
          <div className="alib-dialog" role="alertdialog" aria-modal="true" aria-labelledby="alib-confirm-h">
            <h3 id="alib-confirm-h">{confirm.length === 1 ? "Delete this from your Library?" : `Delete ${confirm.length} items?`}</h3>
            <p>{confirm.length === 1 ? "It" : "They"} will be removed from your Library on every device. Credits already used aren&apos;t refunded.</p>
            <div>
              <button type="button" className="alib-btn" onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button type="button" className="alib-btn main" onClick={() => void remove(confirm)}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="alib-toast" role="status">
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
