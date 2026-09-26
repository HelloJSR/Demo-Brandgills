"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { universalSearch, type SearchHit } from "@/lib/actions/search";

/** Topbar search button + ⌘K / Ctrl+K command palette (Creator & Brand). */
export function SearchPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(t);
  }, [open]);

  function close() {
    setOpen(false);
    setQ("");
    setHits([]);
    setActive(0);
  }

  function onChange(value: string) {
    setQ(value);
    setActive(0);
    const id = ++seq.current;
    if (value.trim().length < 2) {
      setHits([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setTimeout(async () => {
      if (id !== seq.current) return;
      const res = await universalSearch(value).catch(() => [] as SearchHit[]);
      if (id !== seq.current) return;
      setHits(res);
      setLoading(false);
    }, 220);
  }

  function go(hit: SearchHit | undefined) {
    if (!hit) return;
    close();
    router.push(hit.href);
  }

  const groups: { name: string; items: { hit: SearchHit; index: number }[] }[] = [];
  hits.forEach((hit, index) => {
    const g = groups.find((x) => x.name === hit.group);
    if (g) g.items.push({ hit, index });
    else groups.push({ name: hit.group, items: [{ hit, index }] });
  });

  return (
    <>
      <button type="button" className="sp-trigger" onClick={() => setOpen(true)} aria-label="Search (Ctrl+K)">
        <Icon name="search" size={15} />
        <span>Search…</span>
        <kbd>Ctrl K</kbd>
      </button>

      {open && (
        <div className="sp-overlay" role="dialog" aria-modal="true" aria-label="Search" onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div className="sp-box">
            <div className="sp-input">
              <Icon name="search" size={17} />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") close();
                  else if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActive((a) => Math.min(hits.length - 1, a + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActive((a) => Math.max(0, a - 1));
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    go(hits[active]);
                  }
                }}
                placeholder="Search collaborations, brands, chats, agreements, pages…"
                aria-label="Search"
              />
              {loading && <span className="spinner" />}
              <button type="button" className="sp-esc" onClick={close}>
                Esc
              </button>
            </div>
            <div className="sp-results">
              {q.trim().length < 2 ? (
                <div className="sp-hint">
                  <b>Search everything in one place</b>
                  <span>Type a brand or creator name, a collaboration title, or a page like &ldquo;wallet&rdquo;.</span>
                </div>
              ) : !loading && hits.length === 0 ? (
                <div className="sp-hint">
                  <b>No results for &ldquo;{q}&rdquo;</b>
                  <span>Try a shorter word or a different spelling.</span>
                </div>
              ) : (
                groups.map((g) => (
                  <div key={g.name} className="sp-group">
                    <div className="sp-group-label">{g.name}</div>
                    {g.items.map(({ hit, index }) => (
                      <button
                        type="button"
                        key={hit.id}
                        className={`sp-item${index === active ? " active" : ""}`}
                        onMouseEnter={() => setActive(index)}
                        onClick={() => go(hit)}
                      >
                        <span className="sp-item-ic">
                          <Icon name={hit.icon} size={14} />
                        </span>
                        <span className="sp-item-text">
                          <b>{hit.title}</b>
                          <small>{hit.sub}</small>
                        </span>
                        <Icon name="arrowRight" size={13} />
                      </button>
                    ))}
                  </div>
                ))
              )}
            </div>
            <div className="sp-foot">
              <span>
                <kbd>↑</kbd>
                <kbd>↓</kbd> to move
              </span>
              <span>
                <kbd>Enter</kbd> to open
              </span>
              <span>
                <kbd>Esc</kbd> to close
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
