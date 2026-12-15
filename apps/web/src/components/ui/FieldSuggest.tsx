"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { PHRASES, type SuggestKind } from "@/lib/suggest/phrases";
import { matchPhrases, normText } from "@/lib/suggest/match";
import "@/app/field-suggest.css";

// Ready lines under a text field while people type, like a search box. Put
// <FieldSuggest kind="…" /> straight after the <input> or <textarea>: it finds the
// field itself, so the field needs no ref and its own handlers keep working.
// Inputs get whole-line suggestions; textareas suggest the sentence being typed
// (and a few starters while the box is empty). Picking one writes it into the field
// like typing does (undo works, React's onChange fires); nothing is sent.

type Field = HTMLInputElement | HTMLTextAreaElement;
type Pos = { left: number; width: number; top?: number; bottom?: number };

/** `chat` follows the portal: brands and creators get their own replies. */
export type FieldSuggestKind = SuggestKind | "chat";

const MAX = 6;
/** In a textarea, the sentence being typed: from the last . ! ? or line break up to the cursor. */
const SENTENCE = /(?:^|[.!?\n])[ \t]*([^.!?\n]*)$/;

function fieldOf(anchor: HTMLElement | null): Field | null {
  const prev = anchor?.previousElementSibling;
  if (prev instanceof HTMLInputElement || prev instanceof HTMLTextAreaElement) return prev;
  return (prev?.querySelector("input:not([type=hidden]), textarea") as Field | null) ?? null;
}

function insert(el: Field, start: number, end: number, text: string) {
  el.focus();
  el.setSelectionRange(start, end);
  const ok = typeof document.execCommand === "function" && document.execCommand("insertText", false, text);
  if (!ok) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, el.value.slice(0, start) + text + el.value.slice(end));
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.setSelectionRange(start + text.length, start + text.length);
  }
}

export function FieldSuggest({ kind, starters }: { kind: FieldSuggestKind; /** Show the first lines while the field is empty (default: textareas only). */ starters?: boolean }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const path = usePathname() ?? "";
  const resolved: SuggestKind = kind === "chat" ? (path.startsWith("/creator") ? "chat_creator" : "chat_brand") : kind;
  const [items, setItems] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [idx, setIdx] = useState(-1);
  const [pos, setPos] = useState<Pos | null>(null);
  // What the handlers need, kept fresh without re-adding listeners.
  const live = useRef({ items, idx, start: 0, end: 0 });
  useEffect(() => {
    live.current.items = items;
    live.current.idx = idx;
  }, [items, idx]);

  useEffect(() => {
    const el = fieldOf(anchor.current);
    if (!el) return;
    const bank = PHRASES[resolved];
    const area = el instanceof HTMLTextAreaElement;
    const showEmpty = starters ?? area;
    let skip = false;

    const place = () => {
      const r = el.getBoundingClientRect();
      const host = document.getElementById("app") ?? document.body;
      // The page may be zoomed (lib/ui-zoom.ts): positions inside it are in zoomed pixels.
      const z = (host as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || 1;
      const vh = window.innerHeight;
      const below = vh - r.bottom;
      const up = below < 250 && r.top > below;
      setPos({ left: r.left / z, width: r.width / z, ...(up ? { bottom: (vh - r.top + 4) / z } : { top: (r.bottom + 4) / z }) });
    };
    const close = () => {
      setItems([]);
      setIdx(-1);
    };
    const update = () => {
      if (skip) return void (skip = false);
      if (el.disabled || el.readOnly) return close();
      const value = el.value;
      const caret = el.selectionStart ?? value.length;
      let frag = value;
      let start = 0;
      if (area) {
        frag = SENTENCE.exec(value.slice(0, caret))?.[1] ?? "";
        start = caret - frag.length;
      }
      let list: string[];
      if (!value.trim()) list = showEmpty ? bank.slice(0, 5) : [];
      else if (normText(frag).length < 2 || (area && frag.trim().split(/\s+/).length > 8)) list = [];
      else list = matchPhrases(frag, bank, MAX);
      live.current.start = start;
      live.current.end = area ? caret : value.length;
      setTyped(frag);
      setItems(list);
      setIdx(-1);
      if (list.length) place();
    };
    const pick = (i: number) => {
      const text = live.current.items[i];
      if (text === undefined) return;
      const { start, end } = live.current;
      const after = el.value.slice(end, end + 1);
      skip = true;
      insert(el, start, end, area && !/^\s/.test(after) && !/[\s:]$/.test(text) ? `${text} ` : text);
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      const { items: list, idx: at } = live.current;
      if (!list.length || e.isComposing) return;
      const stop = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
        e.stopPropagation();
      };
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        // Up and down only steer the list once it's been entered or in a one-line field.
        if (area && at < 0 && e.key === "ArrowUp") return;
        stop();
        setIdx((i) => ((i + 1 + (e.key === "ArrowDown" ? 1 : -1) + list.length + 1) % (list.length + 1)) - 1);
      } else if ((e.key === "Enter" || e.key === "Tab") && at >= 0 && !e.shiftKey) {
        stop();
        pick(at);
      } else if (e.key === "Escape") {
        stop();
        close();
      }
    };
    const onBlur = () => setTimeout(close, 120);
    const onMove = () => live.current.items.length && place();

    const pickEvent = (e: Event) => pick((e as CustomEvent<number>).detail);
    el.addEventListener("input", update);
    el.addEventListener("focus", update);
    (el as HTMLElement).addEventListener("keydown", onKey);
    el.addEventListener("blur", onBlur);
    el.addEventListener("fsg-pick", pickEvent);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      el.removeEventListener("input", update);
      el.removeEventListener("focus", update);
      (el as HTMLElement).removeEventListener("keydown", onKey);
      el.removeEventListener("blur", onBlur);
      el.removeEventListener("fsg-pick", pickEvent);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [resolved, starters]);

  const words = normText(typed)
    .split(" ")
    .filter((w) => w.length >= 2);
  const host = typeof document === "undefined" ? null : (document.getElementById("app") ?? document.body);

  return (
    <>
      <span ref={anchor} hidden />
      {host &&
        pos &&
        items.length > 0 &&
        createPortal(
          <div className="fsg" role="listbox" aria-label="Suggestions" style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom }} onMouseDown={(e) => e.preventDefault()}>
            {!typed.trim() && <div className="fsg-head">Suggestions</div>}
            {items.map((text, i) => (
              <button
                key={text}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={i === idx}
                className={i === idx ? "at" : undefined}
                onMouseEnter={() => setIdx(i)}
                onClick={() => fieldOf(anchor.current)?.dispatchEvent(new CustomEvent("fsg-pick", { detail: i }))}
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 12h12M12 6l6 6-6 6" />
                </svg>
                <span>
                  {text.split(/(\s+)/).map((part, j) => {
                    const w = normText(part);
                    return w && words.some((t) => w.startsWith(t)) ? <b key={j}>{part}</b> : part;
                  })}
                </span>
              </button>
            ))}
          </div>,
          host,
        )}
    </>
  );
}
