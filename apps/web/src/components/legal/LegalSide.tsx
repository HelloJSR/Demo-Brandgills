"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";

type Item = { id: string; num: string | null; title: string };

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Removes the search highlights again, leaving the text as it was. */
function clearMarks(root: HTMLElement) {
  root.querySelectorAll("mark.lgp-hit").forEach((m) => m.replaceWith(document.createTextNode(m.textContent ?? "")));
  root.normalize();
}

/** Wraps every match of `query` in the article in <mark>; returns the marks in page order. */
function markMatches(root: HTMLElement, query: string): HTMLElement[] {
  const re = new RegExp(escapeRe(query), "gi");
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const node of nodes) {
    const text = node.nodeValue ?? "";
    if (node.parentElement?.closest("button") || !text.match(re)) continue;
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const m of text.matchAll(re)) {
      const at = m.index ?? 0;
      frag.append(text.slice(last, at));
      const mark = document.createElement("mark");
      mark.className = "lgp-hit";
      mark.textContent = m[0];
      frag.append(mark);
      last = at + m[0].length;
    }
    frag.append(text.slice(last));
    node.replaceWith(frag);
  }
  return [...root.querySelectorAll<HTMLElement>("mark.lgp-hit")];
}

/** Beside a legal document: search this page, "On this page" (marks the section being read) and print. */
export function LegalSide({ items, articleId }: { items: Item[]; articleId: string }) {
  const [current, setCurrent] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [total, setTotal] = useState(0);
  const [perSection, setPerSection] = useState<Record<string, number>>({});
  const marks = useRef<HTMLElement[]>([]);
  const at = useRef(-1);

  useEffect(() => {
    const onScroll = () => {
      let cur: string | null = null;
      for (const it of items) {
        const el = document.getElementById(it.id);
        if (el && el.getBoundingClientRect().top < 140) cur = it.id;
      }
      setCurrent(cur);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [items]);

  function search(value: string) {
    setQuery(value);
    const root = document.getElementById(articleId);
    if (!root) return;
    clearMarks(root);
    at.current = -1;
    const q = value.trim();
    const found = q.length >= 2 ? markMatches(root, q) : [];
    marks.current = found;
    setTotal(found.length);
    const counts: Record<string, number> = {};
    for (const m of found) {
      const id = m.closest("section")?.id;
      if (id) counts[id] = (counts[id] ?? 0) + 1;
    }
    setPerSection(counts);
  }

  function next() {
    const list = marks.current;
    if (!list.length) return;
    list[at.current]?.classList.remove("cur");
    at.current = (at.current + 1) % list.length;
    list[at.current].classList.add("cur");
    list[at.current].scrollIntoView({ block: "center" });
  }

  return (
    <aside className="lgp-side">
      <label className="lgp-find">
        <Icon name="search" size={15} />
        <input
          type="search"
          placeholder="Search this page"
          aria-label="Search this page"
          value={query}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              next();
            }
          }}
        />
        {query.trim().length >= 2 && <small>{total ? `${total} found` : "None"}</small>}
      </label>
      <nav className="lgp-toc" aria-label="On this page">
        <b>On this page</b>
        {items.map((it) => (
          <a key={it.id} href={`#${it.id}`} className={current === it.id ? "on" : undefined} aria-current={current === it.id ? "location" : undefined}>
            <i>{it.num ?? "—"}</i>
            <span>{it.title}</span>
            {perSection[it.id] ? <em>{perSection[it.id]}</em> : null}
          </a>
        ))}
      </nav>
      <button type="button" className="lgp-btn lgp-print" onClick={() => window.print()}>
        <Icon name="print" size={15} /> Print or save PDF
      </button>
    </aside>
  );
}
