"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { Icon } from "@/components/icons/Icon";
import { uiZoom } from "@/lib/ui-zoom";

// In-app PDF reader (pdf.js): a slim tool rail — find, outline, page
// stepper, zoom, and download and print when allowed — beside a scrolling column of pages. Each
// page is a canvas plus pdf.js's transparent text layer, so text can be
// selected and search hits highlighted on the real PDF.

type PdfJs = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfJs> | null = null;
function loadPdfjs(): Promise<PdfJs> {
  // The legacy build: the standard one relies on features Safari doesn't have yet and fails to open the file.
  pdfjsPromise ??= (import("pdfjs-dist/legacy/build/pdf.mjs") as Promise<PdfJs>).then((pdfjs) => {
    if (!pdfjs.GlobalWorkerOptions.workerPort) {
      pdfjs.GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
    }
    return pdfjs;
  });
  return pdfjsPromise;
}

const ZOOM_STEPS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

interface Props {
  blob: Blob | null;
  filename: string;
  /** Headings to list in the outline panel, located by text in the PDF. */
  outline?: string[];
  loading?: boolean;
  error?: string | null;
  /** Download and print, which both save a copy. */
  canSave?: boolean;
}

export function PdfViewer({ blob, filename, outline = [], loading, error, canSave = false }: Props) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [pdfjs, setPdfjs] = useState<PdfJs | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<{ w: number; h: number } | null>(null);
  const [pageTexts, setPageTexts] = useState<string[]>([]);
  const [scale, setScale] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [panel, setPanel] = useState<"search" | "outline" | null>(null);
  const [query, setQuery] = useState("");
  const [hit, setHit] = useState(0);

  const scroller = useRef<HTMLDivElement>(null);
  const pageEls = useRef<(HTMLDivElement | null)[]>([]);
  const searchInput = useRef<HTMLInputElement>(null);

  // ---- Load the document ----
  useEffect(() => {
    if (!blob) return;
    let cancelled = false;
    let loaded: PDFDocumentProxy | null = null;
    let task: ReturnType<PdfJs["getDocument"]> | null = null;
    (async () => {
      try {
        const lib = await loadPdfjs();
        const data = new Uint8Array(await blob.arrayBuffer());
        task = lib.getDocument({ data });
        loaded = await task.promise;
        if (cancelled) return;
        const first = (await loaded.getPage(1)).getViewport({ scale: 1 });
        const texts = await Promise.all(
          Array.from({ length: loaded.numPages }, async (_, i) => {
            const tc = await (await loaded!.getPage(i + 1)).getTextContent();
            return tc.items.map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : "") : "")).join("");
          }),
        );
        if (cancelled) return;
        setPdfjs(lib);
        setPageSize({ w: first.width, h: first.height });
        setPageTexts(texts);
        setDoc(loaded);
        setLoadError(null);
      } catch {
        if (!cancelled) setLoadError("Couldn't open this PDF.");
      }
    })();
    return () => {
      cancelled = true;
      task?.destroy();
    };
  }, [blob]);

  // Fit to width on first load (and when the reader is resized before the user zooms).
  const userZoomed = useRef(false);
  useEffect(() => {
    const el = scroller.current;
    if (!el || !pageSize) return;
    const fit = () => {
      if (userZoomed.current) return;
      const avail = el.clientWidth - 48;
      setScale(Math.max(0.5, Math.min(1.6, avail / pageSize.w)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [pageSize]);

  // ---- Search ----
  // Highlights only while the find bar is open; reopening restores the query.
  const q = panel === "search" ? query.trim() : "";
  const hits = useMemo(() => {
    if (!q) return [] as { page: number; nth: number }[];
    const re = new RegExp(escapeRe(q), "gi");
    return pageTexts.flatMap((t, i) => Array.from(t.matchAll(re), (_, nth) => ({ page: i + 1, nth })));
  }, [q, pageTexts]);
  const current = hits[Math.min(hit, hits.length - 1)] ?? null;

  const highlight = useCallback(
    (pageNo: number) => {
      const layer = pageEls.current[pageNo - 1]?.querySelector<HTMLDivElement>(".textLayer");
      if (!layer) return;
      layer.querySelectorAll("mark.pdfv-hit").forEach((m) => m.replaceWith(document.createTextNode(m.textContent ?? "")));
      layer.normalize();
      if (!q) return;
      const re = new RegExp(escapeRe(q), "gi");
      let nth = 0;
      layer.querySelectorAll("span").forEach((span) => {
        const text = span.textContent ?? "";
        if (span.children.length || !re.test(text)) return;
        re.lastIndex = 0;
        const frag = document.createDocumentFragment();
        let last = 0;
        for (const m of text.matchAll(re)) {
          frag.append(text.slice(last, m.index));
          const mark = document.createElement("mark");
          mark.className = "pdfv-hit";
          mark.textContent = m[0];
          if (current && current.page === pageNo && current.nth === nth) mark.classList.add("is-current");
          nth++;
          frag.append(mark);
          last = m.index + m[0].length;
        }
        frag.append(text.slice(last));
        span.replaceChildren(frag);
      });
    },
    [q, current],
  );

  // ---- Render pages ----
  const tasks = useRef<RenderTask[]>([]);
  const [renderTick, setRenderTick] = useState(0);
  useEffect(() => {
    if (!doc || !pdfjs || !scale) return;
    let cancelled = false;
    tasks.current.forEach((t) => t.cancel());
    tasks.current = [];
    (async () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (let i = 1; i <= doc.numPages && !cancelled; i++) {
        const host = pageEls.current[i - 1];
        if (!host) continue;
        const pg = await doc.getPage(i);
        const viewport = pg.getViewport({ scale });
        const canvas = host.querySelector("canvas")!;
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        const task = pg.render({ canvas, viewport, transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0] });
        tasks.current.push(task);
        try {
          await task.promise;
        } catch {
          return; // cancelled by a newer zoom
        }
        if (cancelled) return;
        const layer = host.querySelector<HTMLDivElement>(".textLayer")!;
        layer.replaceChildren();
        const tl = new pdfjs.TextLayer({ textContentSource: await pg.getTextContent(), container: layer, viewport });
        await tl.render();
      }
      if (!cancelled) setRenderTick((t) => t + 1);
    })();
    return () => {
      cancelled = true;
    };
  }, [doc, pdfjs, scale]);

  useEffect(() => {
    if (!doc) return;
    for (let i = 1; i <= doc.numPages; i++) highlight(i);
  }, [doc, highlight, renderTick]);

  const goTo = useCallback((n: number, smooth = true) => {
    const el = pageEls.current[n - 1];
    if (el && scroller.current) scroller.current.scrollTo({ top: el.offsetTop - 16, behavior: smooth ? "smooth" : "auto" });
  }, []);

  // Bring the current hit into view — once per hit, not again on every
  // re-render (zooming re-renders the pages and must not jump back to it).
  const scrolledTo = useRef("");
  useEffect(() => {
    if (!current) {
      scrolledTo.current = "";
      return;
    }
    const key = `${q}|${current.page}|${current.nth}`;
    if (key === scrolledTo.current) return;
    scrolledTo.current = key;
    const mark = pageEls.current[current.page - 1]?.querySelector<HTMLElement>("mark.is-current");
    if (mark && scroller.current) {
      const box = scroller.current.getBoundingClientRect();
      const r = mark.getBoundingClientRect();
      scroller.current.scrollBy({ top: (r.top - box.top - box.height / 3) / uiZoom(), behavior: "smooth" });
    } else goTo(current.page);
  }, [q, current, renderTick, goTo]);

  // Track the page in view.
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const mid = el.scrollTop + el.clientHeight / 3;
    let n = 1;
    pageEls.current.forEach((p, i) => {
      if (p && p.offsetTop <= mid) n = i + 1;
    });
    if (n !== page) {
      setPage(n);
      setPageInput(String(n));
    }
  };

  // ---- Outline: find each heading's page ----
  const outlineItems = useMemo(
    () =>
      outline.map((title) => {
        const t = title.toLowerCase();
        // Headings sit on their own line, optionally led by a section number ("01 SCOPE OF WORK").
        const isHeading = (l: string) => {
          const line = l.trim().toLowerCase();
          return line === t || line.replace(/^\d+\s+/, "") === t;
        };
        let at = pageTexts.findIndex((txt) => txt.split("\n").some(isHeading));
        if (at < 0) at = pageTexts.findIndex((txt) => txt.toLowerCase().includes(t));
        return { title, page: at + 1 };
      }),
    [outline, pageTexts],
  );

  // ---- Zoom / actions ----
  const zoom = (dir: 1 | -1) => {
    if (!scale) return;
    userZoomed.current = true;
    const next = dir > 0 ? ZOOM_STEPS.find((z) => z > scale + 0.01) : [...ZOOM_STEPS].reverse().find((z) => z < scale - 0.01);
    if (next) setScale(next);
  };

  const download = () => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const print = () => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    frame.src = url;
    frame.onload = () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        window.open(url, "_blank");
      }
      setTimeout(() => {
        frame.remove();
        URL.revokeObjectURL(url);
      }, 60_000);
    };
    document.body.appendChild(frame);
  };

  const togglePanel = (p: "search" | "outline") => {
    setPanel((cur) => (cur === p ? null : p));
    if (p === "search") setTimeout(() => searchInput.current?.focus(), 0);
  };

  const stepHit = (dir: 1 | -1) => hits.length && setHit((h) => (h + dir + hits.length) % hits.length);

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      stepHit(e.shiftKey ? -1 : 1);
    } else if (e.key === "Escape") setPanel(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
      e.preventDefault();
      setPanel("search");
      setTimeout(() => searchInput.current?.select(), 0);
    }
  };

  const numPages = doc?.numPages ?? 0;
  const busy = loading || (!!blob && !doc && !loadError);
  const shownError = error || loadError;

  return (
    <div className="pdfv" onKeyDown={onKeyDown}>
      <div className="pdfv-rail" role="toolbar" aria-label="PDF tools" aria-orientation="vertical">
        <button type="button" className={`pdfv-tool${panel === "search" ? " on" : ""}`} onClick={() => togglePanel("search")} disabled={!doc} data-tip="Find in document" aria-label="Find in document">
          <Icon name="search" size={18} />
        </button>
        <button type="button" className={`pdfv-tool${panel === "outline" ? " on" : ""}`} onClick={() => togglePanel("outline")} disabled={!doc || !outline.length} data-tip="Outline" aria-label="Outline">
          <Icon name="list" size={18} />
        </button>
        <span className="pdfv-sep" />
        <button type="button" className="pdfv-tool" onClick={() => goTo(page - 1)} disabled={!doc || page <= 1} data-tip="Previous page" aria-label="Previous page">
          <Icon name="chevronUp" size={18} />
        </button>
        <input
          className="pdfv-page"
          value={pageInput}
          inputMode="numeric"
          aria-label="Page number"
          disabled={!doc}
          onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ""))}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            const n = Math.max(1, Math.min(numPages, Number(pageInput) || 1));
            setPageInput(String(n));
            goTo(n);
          }}
          onBlur={() => setPageInput(String(page))}
        />
        <span className="pdfv-total" aria-label={`of ${numPages} pages`}>
          {numPages || "–"}
        </span>
        <button type="button" className="pdfv-tool" onClick={() => goTo(page + 1)} disabled={!doc || page >= numPages} data-tip="Next page" aria-label="Next page">
          <Icon name="chevronDown" size={18} />
        </button>
        <span className="pdfv-sep" />
        <button type="button" className="pdfv-tool" onClick={() => zoom(-1)} disabled={!doc || (scale ?? 1) <= ZOOM_STEPS[0]} data-tip="Zoom out" aria-label="Zoom out">
          <Icon name="zoomOut" size={18} />
        </button>
        <span className="pdfv-zoom">{scale ? `${Math.round(scale * 100)}%` : ""}</span>
        <button type="button" className="pdfv-tool" onClick={() => zoom(1)} disabled={!doc || (scale ?? 1) >= ZOOM_STEPS[ZOOM_STEPS.length - 1]} data-tip="Zoom in" aria-label="Zoom in">
          <Icon name="zoomIn" size={18} />
        </button>
        {canSave && (
          <>
            <span className="pdfv-sep" />
            <button type="button" className="pdfv-tool" onClick={download} disabled={!blob} data-tip="Download PDF" aria-label="Download PDF">
              <Icon name="download" size={18} />
            </button>
            <button type="button" className="pdfv-tool" onClick={print} disabled={!blob} data-tip="Print" aria-label="Print">
              <Icon name="print" size={18} />
            </button>
          </>
        )}
      </div>

      <div className="pdfv-main">
        {panel === "search" && (
          <div className="pdfv-panel pdfv-find">
            <Icon name="search" size={14} />
            <input
              ref={searchInput}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setHit(0);
              }}
              onKeyDown={onSearchKey}
              placeholder="Find in agreement…"
              aria-label="Find in agreement"
            />
            <span className="pdfv-count">{q ? (hits.length ? `${Math.min(hit, hits.length - 1) + 1} / ${hits.length}` : "No results") : ""}</span>
            <button type="button" onClick={() => stepHit(-1)} disabled={!hits.length} aria-label="Previous result">
              <Icon name="chevronUp" size={14} />
            </button>
            <button type="button" onClick={() => stepHit(1)} disabled={!hits.length} aria-label="Next result">
              <Icon name="chevronDown" size={14} />
            </button>
            <button type="button" onClick={() => setPanel(null)} aria-label="Close search">
              <Icon name="close" size={12} />
            </button>
          </div>
        )}
        {panel === "outline" && (
          <div className="pdfv-panel pdfv-outline">
            <div className="pdfv-outline-head">Outline</div>
            {outlineItems.map((o, i) => (
              <button
                type="button"
                key={o.title}
                disabled={o.page < 1}
                onClick={() => {
                  goTo(o.page);
                  setPanel(null);
                }}
              >
                <span className="pdfv-outline-num">{String(i + 1).padStart(2, "0")}</span>
                <span className="pdfv-outline-title">{o.title}</span>
                <span className="pdfv-outline-page">{o.page > 0 ? o.page : ""}</span>
              </button>
            ))}
          </div>
        )}

        <div className="pdfv-scroll" ref={scroller} onScroll={onScroll} tabIndex={0} aria-label="Agreement PDF">
          {shownError ? (
            <div className="pdfv-state is-error">
              <Icon name="warning" size={20} />
              {shownError}
            </div>
          ) : busy || !doc || !scale || !pageSize ? (
            <div className="pdfv-state">
              <span className="pdfv-spin" aria-hidden />
              Preparing PDF…
            </div>
          ) : (
            Array.from({ length: numPages }, (_, i) => (
              <div
                key={i}
                className="pdfv-sheet"
                ref={(el) => {
                  pageEls.current[i] = el;
                }}
                style={{ width: pageSize.w * scale, height: pageSize.h * scale, ["--scale-factor" as string]: scale, ["--total-scale-factor" as string]: scale }}
              >
                <canvas style={{ width: pageSize.w * scale, height: pageSize.h * scale }} />
                <div className="textLayer" />
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
