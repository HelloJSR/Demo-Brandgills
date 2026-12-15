"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";

// Media Studio → open a creation. A full viewer: browse with ← →, zoom and pan, full screen,
// download a properly named file, copy the image, share it, make a variation, remix the
// prompt, or remove it. Every control works on images; videos get the ones that apply.

export interface ViewerItem {
  id: string;
  kind: "image" | "video";
  src: string;
  prompt: string;
  at: string;
  toolTitle: string;
  /** Credits a new one costs (0 while the free allowance lasts). */
  cost: number;
}

const isVideo = (it: ViewerItem) => it.kind === "video" || /\.mp4(\?|$)|^data:video\//i.test(it.src);

/** "<what they asked>. Style: …. Aspect ratio 1:1." → the parts. */
function splitPrompt(p: string) {
  const style = p.match(/Style:\s*([^.]+)\./i)?.[1]?.trim() ?? null;
  const ratio = p.match(/Aspect ratio\s*(\d+(?:\.\d+)?:\d+(?:\.\d+)?)/i)?.[1] ?? null;
  const camera = p.match(/Camera:\s*([^.]+)\./i)?.[1]?.trim() ?? null;
  const idea = p.split(/\.\s*Style:/i)[0].trim() || p;
  const [look, ...extras] = (style ?? "").split(",").map((s) => s.trim());
  return { idea, look: look || null, extras: extras.filter(Boolean), ratio, camera };
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "creation";

function bytesOf(src: string): number | null {
  if (!src.startsWith("data:")) return null;
  const b64 = src.slice(src.indexOf(",") + 1);
  return Math.round((b64.length * 3) / 4);
}
const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

async function blobOf(src: string): Promise<Blob> {
  const res = await fetch(src);
  if (!res.ok) throw new Error("download failed");
  return res.blob();
}

/** Browsers only copy PNG images, so anything else is redrawn as PNG first. */
async function asPng(blob: Blob): Promise<Blob> {
  if (blob.type === "image/png") return blob;
  // Drawn through an <img>, so JPEG, WebP and SVG all work.
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth || 1024;
    c.height = img.naturalHeight || 1024;
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error("png"))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function MediaViewer({
  items,
  index,
  onIndex,
  onClose,
  onToast,
  onRemix,
  onVariation,
  onDelete,
}: {
  items: ViewerItem[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  onToast: (msg: string) => void;
  onRemix: (it: ViewerItem) => void;
  onVariation: (it: ViewerItem) => void;
  onDelete: (it: ViewerItem) => void;
}) {
  const it = items[index];
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [full, setFull] = useState(false);
  const [moreText, setMoreText] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState<"dl" | "copy" | "share" | null>(null);
  const [bg, setBg] = useState<"dark" | "light" | "check">("dark");
  const stage = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  // New item: reset the view.
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setDims(null);
    setMoreText(false);
    setSure(false);
  }, [it?.id]);

  const go = useCallback((d: number) => items.length > 1 && onIndex((index + d + items.length) % items.length), [index, items.length, onIndex]);

  const zoomTo = useCallback((z: number) => {
    const next = Math.min(4, Math.max(1, Math.round(z * 100) / 100));
    setZoom(next);
    if (next === 1) setPan({ x: 0, y: 0 });
  }, []);

  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void card.current?.requestFullscreen?.().catch(() => onToast("Full screen isn't available here."));
  }, [onToast]);

  useEffect(() => {
    const onFs = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const download = useCallback(async () => {
    if (!it) return;
    setBusy("dl");
    try {
      const blob = await blobOf(it.src);
      const ext = (blob.type.split("/")[1] || (isVideo(it) ? "mp4" : "png")).replace("jpeg", "jpg").replace("svg+xml", "svg").replace(/\W.*/, "");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${slug(splitPrompt(it.prompt).idea)}-${new Date(it.at).toISOString().slice(0, 16).replace(/\D/g, "")}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      onToast("Downloaded.");
    } catch {
      window.open(it.src, "_blank", "noopener");
      onToast("Opened in a new tab. Save it from there.");
    } finally {
      setBusy(null);
    }
  }, [it, onToast]);

  const copyImage = useCallback(async () => {
    if (!it) return;
    setBusy("copy");
    try {
      // The write starts inside the click (Safari needs that); the image arrives as a promise.
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blobOf(it.src).then(asPng) })]);
      onToast("Image copied. Paste it anywhere.");
    } catch {
      onToast("Your browser can't copy images. Use Download instead.");
    } finally {
      setBusy(null);
    }
  }, [it, onToast]);

  const share = useCallback(async () => {
    if (!it) return;
    setBusy("share");
    try {
      const blob = await blobOf(it.src);
      const file = new File([blob], `${slug(splitPrompt(it.prompt).idea)}.${blob.type.split("/")[1] || "png"}`, { type: blob.type });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "AI creation", text: splitPrompt(it.prompt).idea });
      } else if (/^https?:/.test(it.src)) {
        await navigator.clipboard.writeText(it.src);
        onToast("Link copied.");
      } else {
        onToast("Sharing isn't supported in this browser. Use Download or Copy image.");
      }
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") onToast("Couldn't share it. Use Download instead.");
    } finally {
      setBusy(null);
    }
  }, [it, onToast]);

  // Keyboard: ← → browse, + − 0 zoom, F full screen, D download, Esc close.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest("input, textarea, [contenteditable]")) return;
      if (e.key === "Escape") {
        if (document.fullscreenElement) return;
        if (zoom > 1) return zoomTo(1);
        return onClose();
      }
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "+" || e.key === "=") zoomTo(zoom + 0.5);
      else if (e.key === "-") zoomTo(zoom - 0.5);
      else if (e.key === "0") zoomTo(1);
      else if (e.key.toLowerCase() === "f") toggleFull();
      else if (e.key.toLowerCase() === "d") void download();
      else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [go, zoom, zoomTo, onClose, toggleFull, download]);

  if (!it) return null;
  const video = isVideo(it);
  const p = splitPrompt(it.prompt);
  const bytes = bytesOf(it.src);
  const made = new Date(it.at);

  return (
    <div className="mv" role="dialog" aria-modal="true" aria-label="Creation viewer" onClick={onClose}>
      <div ref={card} className={`mv-card${full ? " full" : ""}`} onClick={(e) => e.stopPropagation()}>
        {/* ---------------- stage ---------------- */}
        <div
          ref={stage}
          className={`mv-stage bg-${bg}${zoom > 1 ? " zoomed" : ""}`}
          onWheel={(e) => {
            if (video) return;
            zoomTo(zoom + (e.deltaY < 0 ? 0.25 : -0.25));
          }}
          onDoubleClick={() => !video && zoomTo(zoom > 1 ? 1 : 2)}
          onPointerDown={(e) => {
            if (zoom <= 1) return;
            (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            setPan({ x: d.px + (e.clientX - d.x) / zoom, y: d.py + (e.clientY - d.y) / zoom });
          }}
          onPointerUp={() => (drag.current = null)}
        >
          {video ? (
            <video key={it.id} src={it.src} controls autoPlay playsInline loop />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={it.id}
              src={it.src}
              alt={p.idea}
              draggable={false}
              onLoad={(e) => setDims({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              style={{ transform: `scale(${zoom}) translate(${pan.x}px, ${pan.y}px)` }}
            />
          )}

          <div className="mv-top">
            <span className="mv-chip">
              <Icon name={video ? "video" : "image"} size={12} />
              {video ? "Video" : "Image"}
              {items.length > 1 && (
                <em>
                  {index + 1} / {items.length}
                </em>
              )}
            </span>
            <span className="mv-sp" />
            {!video && (
              <div className="mv-bgs" role="group" aria-label="Background">
                {(["dark", "light", "check"] as const).map((b) => (
                  <button key={b} type="button" className={`mv-bg ${b}${bg === b ? " on" : ""}`} onClick={() => setBg(b)} aria-label={`${b} background`} title={`${b[0].toUpperCase()}${b.slice(1)} background`} />
                ))}
              </div>
            )}
            <button type="button" className="mv-ic" onClick={toggleFull} aria-label={full ? "Exit full screen" : "Full screen"} title={full ? "Exit full screen (F)" : "Full screen (F)"}>
              <Icon name={full ? "zoomOut" : "external"} size={16} />
            </button>
          </div>

          {items.length > 1 && (
            <>
              <button type="button" className="mv-nav prev" onClick={() => go(-1)} aria-label="Previous" title="Previous (←)">
                <Icon name="chevronLeft" size={20} />
              </button>
              <button type="button" className="mv-nav next" onClick={() => go(1)} aria-label="Next" title="Next (→)">
                <Icon name="chevronRight" size={20} />
              </button>
            </>
          )}

          {!video && (
            <div className="mv-zoom" role="group" aria-label="Zoom">
              <button type="button" onClick={() => zoomTo(zoom - 0.5)} disabled={zoom <= 1} aria-label="Zoom out" title="Zoom out (−)">
                <Icon name="minus" size={14} />
              </button>
              <button type="button" className="mv-zoom-v" onClick={() => zoomTo(1)} title="Fit (0)">
                {Math.round(zoom * 100)}%
              </button>
              <button type="button" onClick={() => zoomTo(zoom + 0.5)} disabled={zoom >= 4} aria-label="Zoom in" title="Zoom in (+)">
                <Icon name="plus" size={14} />
              </button>
            </div>
          )}
        </div>

        {/* ---------------- side ---------------- */}
        <aside className="mv-side">
          <header className="mv-head">
            <div>
              <span className="mv-kicker">
                <Icon name="ai" size={12} /> {it.toolTitle}
              </span>
              <h3>{p.idea.length > 70 ? `${p.idea.slice(0, 70)}…` : p.idea}</h3>
            </div>
            <button type="button" className="mv-ic ghost" onClick={onClose} aria-label="Close" title="Close (Esc)">
              <Icon name="close" size={16} />
            </button>
          </header>

          <section className="mv-sec">
            <div className="mv-sec-h">
              <span>Prompt</span>
              <button
                type="button"
                className="mv-link"
                onClick={() => {
                  void navigator.clipboard?.writeText(it.prompt).then(
                    () => onToast("Prompt copied."),
                    () => onToast("Couldn't copy. Select the text instead."),
                  );
                }}
              >
                <Icon name="copy" size={12} /> Copy
              </button>
            </div>
            <p className={`mv-prompt${moreText ? " open" : ""}`}>{p.idea}</p>
            {p.idea.length > 160 && (
              <button type="button" className="mv-link" onClick={() => setMoreText((v) => !v)}>
                {moreText ? "Show less" : "Show more"}
              </button>
            )}
            {(p.look || p.ratio || p.camera || p.extras.length > 0) && (
              <div className="mv-tags">
                {p.look && <span className="gold">{p.look}</span>}
                {p.ratio && <span>{p.ratio}</span>}
                {p.camera && <span>Camera: {p.camera}</span>}
                {p.extras.map((x) => (
                  <span key={x}>{x}</span>
                ))}
              </div>
            )}
          </section>

          <dl className="mv-meta">
            <div>
              <dt>Created</dt>
              <dd title={made.toLocaleString("en-IN")}>{made.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</dd>
            </div>
            {dims && (
              <div>
                <dt>Size</dt>
                <dd>
                  {dims.w} × {dims.h}
                </dd>
              </div>
            )}
            {bytes && (
              <div>
                <dt>File</dt>
                <dd>{size(bytes)}</dd>
              </div>
            )}
            <div>
              <dt>Model</dt>
              <dd>{it.toolTitle}</dd>
            </div>
          </dl>

          <div className="mv-acts">
            <button type="button" className="mv-btn primary" onClick={() => void download()} disabled={busy === "dl"}>
              {busy === "dl" ? <span className="mv-spin" /> : <Icon name="download" size={16} />}
              <span>
                <b>Download</b>
                <small>{video ? "MP4" : "Full quality"}</small>
              </span>
            </button>
            <div className="mv-grid">
              {!video && (
                <button type="button" className="mv-btn" onClick={() => void copyImage()} disabled={busy === "copy"}>
                  {busy === "copy" ? <span className="mv-spin" /> : <Icon name="copy" size={15} />}
                  Copy image
                </button>
              )}
              <button type="button" className="mv-btn" onClick={() => void share()} disabled={busy === "share"}>
                {busy === "share" ? <span className="mv-spin" /> : <Icon name="send" size={15} />}
                Share
              </button>
              <button type="button" className="mv-btn" onClick={() => onVariation(it)} title={`Make another from the same prompt${it.cost ? ` (${it.cost} credits)` : " (free)"}`}>
                <Icon name="star" size={15} />
                Variation
                <em>{it.cost ? `${it.cost} cr` : "Free"}</em>
              </button>
              <button type="button" className="mv-btn" onClick={() => onRemix(it)} title="Load this prompt to edit it">
                <Icon name="pen" size={15} />
                Edit prompt
              </button>
            </div>
          </div>

          <footer className="mv-foot">
            {sure ? (
              <div className="mv-confirm">
                <span>Remove from your Library?</span>
                <button type="button" className="mv-btn sm" onClick={() => setSure(false)}>
                  Keep
                </button>
                <button type="button" className="mv-btn sm danger" onClick={() => onDelete(it)}>
                  Remove
                </button>
              </div>
            ) : (
              <>
                <button type="button" className="mv-link danger" onClick={() => setSure(true)}>
                  <Icon name="trash" size={13} /> Remove
                </button>
                <span className="mv-keys">← → browse · + − zoom · F full screen · D download</span>
              </>
            )}
          </footer>
        </aside>
      </div>
    </div>
  );
}
