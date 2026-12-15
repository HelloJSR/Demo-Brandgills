"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AiTextarea } from "@/components/ai/AiTextarea";
import type { FieldSuggestKind } from "@/components/ui/FieldSuggest";
import { useAiTools } from "@/components/ai/useAiTools";
import { Icon } from "@/components/icons/Icon";
import { EmojiPicker } from "@/components/ui/EmojiPicker";
import { BULLET_LINE, HEADING_LINE, NUMBERED_LINE, QUOTE_LINE, countWordsOf, plainText } from "@/lib/markdown-lite";

// Rich text editor for descriptions, bios and similar text. It is still a real
// <textarea name=…> underneath, holding "markdown-lite" (**bold**, *italic*,
// headings, quotes, lists, links) — so forms, server actions, the AI helper and
// old plain-text data all keep working. On top: a grouped toolbar that lights up
// for the formatting under the cursor, a "/" quick-insert menu, AI in the
// toolbar, Write / Split / Preview, templates, emoji, a word goal and full screen.

export interface EditorTemplate {
  label: string;
  text: string;
}

type Tool = "heading" | "quote" | "bold" | "italic" | "bullets" | "numbers" | "link" | "clear";

const LIST_BULLET = /^(\s*)[-*•]\s+/;
const LIST_NUMBER = /^(\s*)(\d+)[.)]\s+/;
const ANY_BLOCK = /^\s*(?:#{1,3}\s+|>\s?|[-*•]\s+|\d+[.)]\s+)/;

/** Replace [start,end) with `text`, keeping the browser's undo history where it can. */
function put(el: HTMLTextAreaElement, start: number, end: number, text: string, selStart: number, selEnd: number) {
  el.focus();
  el.setSelectionRange(start, end);
  const ok = typeof document.execCommand === "function" && document.execCommand("insertText", false, text);
  if (!ok) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    setter?.call(el, el.value.slice(0, start) + text + el.value.slice(end));
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  el.setSelectionRange(selStart, selEnd);
}

function wrapInline(el: HTMLTextAreaElement, marker: string) {
  const { selectionStart: s, selectionEnd: e, value: v } = el;
  const sel = v.slice(s, e);
  const m = marker.length;
  const isItalic = marker === "*";
  const inside = sel.length >= 2 * m && sel.startsWith(marker) && sel.endsWith(marker) && !(isItalic && sel.startsWith("**"));
  const outside = v.slice(s - m, s) === marker && v.slice(e, e + m) === marker && !(isItalic && (v[s - 2] === "*" || v[e + 1] === "*"));
  if (inside) {
    const inner = sel.slice(m, sel.length - m);
    put(el, s, e, inner, s, s + inner.length);
  } else if (outside) {
    put(el, s - m, e + m, sel, s - m, s - m + sel.length);
  } else {
    const text = sel || (isItalic ? "italic text" : "bold text");
    put(el, s, e, `${marker}${text}${marker}`, s + m, s + m + text.length);
  }
}

/** The whole lines the selection touches. */
function lineRange(el: HTMLTextAreaElement) {
  const { selectionStart: s, selectionEnd: e, value: v } = el;
  const start = v.lastIndexOf("\n", s - 1) + 1;
  const nl = v.indexOf("\n", e);
  return { start, end: nl === -1 ? v.length : nl };
}

/** Turn the selected lines into (or back out of) a block: heading, quote, bullets, numbers. */
function toggleBlock(el: HTMLTextAreaElement, kind: "heading" | "quote" | "bullets" | "numbers") {
  const { start, end } = lineRange(el);
  const lines = el.value.slice(start, end).split("\n");
  const test = { heading: HEADING_LINE, quote: QUOTE_LINE, bullets: BULLET_LINE, numbers: NUMBERED_LINE }[kind];
  const allMine = lines.some((l) => l.trim()) && lines.every((l) => !l.trim() || test.test(l));
  let n = 0;
  const next = lines.map((l) => {
    // An empty line on its own (cursor on a blank line) starts the block there.
    if (!l.trim() && lines.length > 1) return l;
    const bare = l.replace(ANY_BLOCK, "");
    if (allMine) return bare;
    n++;
    return { heading: `## ${bare}`, quote: `> ${bare}`, bullets: `- ${bare}`, numbers: `${n}. ${bare}` }[kind];
  });
  const text = next.join("\n");
  put(el, start, end, text, start + text.length, start + text.length);
}

function insertLink(el: HTMLTextAreaElement) {
  const { selectionStart: s, selectionEnd: e, value: v } = el;
  const sel = v.slice(s, e) || "link text";
  const text = `[${sel}](https://)`;
  const urlStart = s + sel.length + 3;
  put(el, s, e, text, urlStart, urlStart + "https://".length);
}

function clearFormatting(el: HTMLTextAreaElement) {
  const { selectionStart: s, selectionEnd: e, value: v } = el;
  const [a, b] = s === e ? [0, v.length] : [s, e];
  const cleaned = plainText(v.slice(a, b));
  put(el, a, b, cleaned, a, a + cleaned.length);
}

/** Which formatting the cursor is sitting in — lights up the toolbar. */
function activeAt(el: HTMLTextAreaElement): Set<Tool> {
  const on = new Set<Tool>();
  const v = el.value;
  const pos = el.selectionStart;
  const start = v.lastIndexOf("\n", pos - 1) + 1;
  const nl = v.indexOf("\n", pos);
  const line = v.slice(start, nl === -1 ? v.length : nl);
  if (HEADING_LINE.test(line)) on.add("heading");
  if (QUOTE_LINE.test(line)) on.add("quote");
  if (BULLET_LINE.test(line)) on.add("bullets");
  if (NUMBERED_LINE.test(line)) on.add("numbers");
  const before = v.slice(start, pos);
  if ((before.match(/\*\*/g) ?? []).length % 2 === 1) on.add("bold");
  if ((before.replace(/\*\*/g, "").match(/\*/g) ?? []).length % 2 === 1) on.add("italic");
  return on;
}

// ---- toolbar ----
const GROUPS: { tools: Tool[]; basic: boolean }[] = [
  { tools: ["heading", "quote"], basic: false },
  { tools: ["bold", "italic"], basic: true },
  { tools: ["bullets", "numbers"], basic: true },
  { tools: ["link"], basic: false },
];
const BASIC_TOOLS = new Set<Tool>(["bold", "italic", "bullets"]);

const TITLE: Record<Tool, string> = {
  heading: "Heading",
  quote: "Quote",
  bold: "Bold (Ctrl+B)",
  italic: "Italic (Ctrl+I)",
  bullets: "Bullet list",
  numbers: "Numbered list",
  link: "Link (Ctrl+K)",
  clear: "Clear formatting",
};

function Glyph({ tool }: { tool: Tool }): ReactNode {
  const svg = (children: ReactNode) => (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
  switch (tool) {
    case "heading":
      return <b className="rte-glyph rte-glyph-h">H</b>;
    case "bold":
      return <b className="rte-glyph">B</b>;
    case "italic":
      return <i className="rte-glyph">I</i>;
    case "quote":
      return svg(
        <>
          <path d="M7 7h4v4c0 3-1.5 5-4 6" />
          <path d="M14 7h4v4c0 3-1.5 5-4 6" />
        </>,
      );
    case "bullets":
      return svg(
        <>
          <path d="M9 6h11M9 12h11M9 18h11" />
          <circle cx="4.5" cy="6" r="1" fill="currentColor" />
          <circle cx="4.5" cy="12" r="1" fill="currentColor" />
          <circle cx="4.5" cy="18" r="1" fill="currentColor" />
        </>,
      );
    case "numbers":
      return svg(
        <>
          <path d="M10 6h10M10 12h10M10 18h10" />
          <path d="M4 5l1.5-1v4M3.5 13.5c0-1 2.5-1 2.5 0 0 1-2.5 2-2.5 3h2.5" strokeWidth="1.4" />
        </>,
      );
    case "link":
      return <Icon name="link" size={15} />;
    case "clear":
      return svg(<path d="M5 5h14M12 5v6M8 19h8M9 15l6-6" />);
  }
}

// ---- "/" quick-insert menu ----
type SlashKind = "heading" | "quote" | "bullets" | "numbers" | "ai" | "template";
interface SlashItem {
  key: string;
  label: string;
  sub: string;
  kind: SlashKind;
  /** For templates: the text to insert. */
  text?: string;
}

function SlashIcon({ kind }: { kind: SlashKind }) {
  if (kind === "ai") return <span className="rte-spark">✦</span>;
  if (kind === "template") return <Icon name="agreement" size={14} />;
  return <Glyph tool={kind} />;
}

export function RichTextEditor({
  id,
  name,
  defaultValue = "",
  value: controlled,
  placeholder,
  rows = 6,
  required,
  maxLength,
  minWords,
  maxWords,
  toolbar = "full",
  templates = [],
  aiContext,
  aiLabel,
  suggest,
  onValueChange,
}: {
  id?: string;
  name: string;
  defaultValue?: string;
  /** Controlled text — for forms that also change it themselves (AI, starter lines, undo). Pair with onValueChange. */
  value?: string;
  placeholder?: string;
  rows?: number;
  required?: boolean;
  /** Hard cap on characters typed (including formatting marks). */
  maxLength?: number;
  /** Word range the text should land in (counted without formatting marks). */
  minWords?: number;
  maxWords?: number;
  /** "basic" = bold / italic / bullets / emoji only, for short fields like a bio. */
  toolbar?: "basic" | "full";
  templates?: EditorTemplate[];
  aiContext?: string;
  aiLabel?: string;
  /** Ready lines to suggest while typing (lib/suggest/phrases.ts). */
  suggest?: FieldSuggestKind;
  onValueChange?: (value: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [typed, setValue] = useState(controlled ?? defaultValue);
  const value = controlled ?? typed;

  // A controlled value changed from outside (not by typing here): show it.
  useEffect(() => {
    const el = ref.current;
    if (controlled === undefined || !el || el.value === controlled) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    setter?.call(el, controlled);
  }, [controlled]);
  const [full, setFull] = useState(false);
  const aiOn = useAiTools();
  const [menu, setMenu] = useState(false);
  const [active, setActive] = useState<Set<Tool>>(new Set());
  const [slash, setSlash] = useState<{ at: number; query: string; index: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const full_ = toolbar === "full";

  // Grow with the text (full screen and split fill their space instead).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (full) {
      el.style.height = "";
      return;
    }
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, 480)}px`;
  }, [value, full]);

  useEffect(() => {
    if (!full && !menu) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(false);
        setFull(false);
      }
    };
    const onDown = (e: MouseEvent) => {
      if (menu && menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [full, menu]);

  const refreshActive = useCallback(() => {
    if (ref.current) setActive(activeAt(ref.current));
  }, []);

  const run = (tool: Tool) => {
    const el = ref.current;
    if (!el) return;
    if (tool === "bold") wrapInline(el, "**");
    else if (tool === "italic") wrapInline(el, "*");
    else if (tool === "heading" || tool === "quote" || tool === "bullets" || tool === "numbers") toggleBlock(el, tool);
    else if (tool === "link") insertLink(el);
    else clearFormatting(el);
    refreshActive();
  };

  const openAi = () => {
    const btn = ref.current?.closest(".ai-ta")?.querySelector<HTMLButtonElement>(".ai-ta-trigger");
    btn?.click();
  };

  const insertText = (text: string) => {
    const el = ref.current;
    if (!el) return;
    const at = el.selectionStart + text.length;
    put(el, el.selectionStart, el.selectionEnd, text, at, at);
  };

  const insertTemplate = (t: EditorTemplate) => {
    const el = ref.current;
    if (!el) return;
    setMenu(false);
    put(el, 0, el.value.length, t.text, t.text.length, t.text.length);
  };

  // ---- "/" menu ----
  const slashItems: SlashItem[] = [
    ...(full_
      ? ([
          { key: "heading", label: "Heading", sub: "Section title", kind: "heading" },
          { key: "quote", label: "Quote", sub: "Highlight a line", kind: "quote" },
        ] as SlashItem[])
      : []),
    { key: "bullets", label: "Bullet list", sub: "Simple list", kind: "bullets" },
    ...(full_ ? ([{ key: "numbers", label: "Numbered list", sub: "Steps in order", kind: "numbers" }] as SlashItem[]) : []),
    ...(aiOn ? ([{ key: "ai", label: "Write with AI", sub: "Draft or improve this text", kind: "ai" }] as SlashItem[]) : []),
    ...templates.map((t): SlashItem => ({ key: `t-${t.label}`, label: t.label, sub: "Template", kind: "template", text: t.text })),
  ];
  const shown = slash ? slashItems.filter((i) => i.label.toLowerCase().includes(slash.query.toLowerCase())) : [];

  const chooseSlash = (item: SlashItem) => {
    const el = ref.current;
    if (!el || !slash) return;
    const caret = el.selectionStart;
    setSlash(null);
    put(el, slash.at, caret, "", slash.at, slash.at); // drop the "/query"
    if (item.kind === "ai") setTimeout(openAi, 0);
    else if (item.kind === "template") put(el, 0, el.value.length, item.text ?? "", (item.text ?? "").length, (item.text ?? "").length);
    else toggleBlock(el, item.kind);
    refreshActive();
  };

  const onInput = (el: HTMLTextAreaElement) => {
    setValue(el.value);
    onValueChange?.(el.value);
    const pos = el.selectionStart;
    const lineStart = el.value.lastIndexOf("\n", pos - 1) + 1;
    const typed = el.value.slice(lineStart, pos);
    // "/" at the start of a line opens the menu; what follows filters it.
    const m = typed.match(/^\/([\w ]{0,20})$/);
    if (m) setSlash((s) => ({ at: lineStart, query: m[1], index: s && s.at === lineStart ? Math.min(s.index, 99) : 0 }));
    else if (slash) setSlash(null);
    setActive(activeAt(el));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || e.target !== el) return;
    const mod = e.ctrlKey || e.metaKey;

    if (slash && shown.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const d = e.key === "ArrowDown" ? 1 : -1;
        setSlash({ ...slash, index: (slash.index + d + shown.length) % shown.length });
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        chooseSlash(shown[Math.min(slash.index, shown.length - 1)]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setSlash(null);
        return;
      }
    }

    if (mod && e.key.toLowerCase() === "b") {
      e.preventDefault();
      run("bold");
    } else if (mod && e.key.toLowerCase() === "i") {
      e.preventDefault();
      run("italic");
    } else if (mod && e.key.toLowerCase() === "k" && full_) {
      e.preventDefault();
      run("link");
    } else if (e.key === "Enter" && !e.shiftKey && !mod && el.selectionStart === el.selectionEnd) {
      // Keep a list / quote going; Enter on an empty item ends it.
      const pos = el.selectionStart;
      const lineStart = el.value.lastIndexOf("\n", pos - 1) + 1;
      const line = el.value.slice(lineStart, pos);
      const b = line.match(LIST_BULLET);
      const n = line.match(LIST_NUMBER);
      const q = line.match(/^(\s*)>\s?/);
      const marker = b ? "- " : n && full_ ? `${Number(n[2]) + 1}. ` : q && full_ ? "> " : null;
      if (marker) {
        e.preventDefault();
        if (line.replace(ANY_BLOCK, "").trim() === "") put(el, lineStart, pos, "", lineStart, lineStart);
        else put(el, pos, pos, `\n${marker}`, pos + 1 + marker.length, pos + 1 + marker.length);
        refreshActive();
      }
    }
  };

  // ---- live count / goal ----
  const words = countWordsOf(value);
  const chars = plainText(value).length;
  const minutes = Math.max(1, Math.round(words / 200));
  const goal = maxWords ?? minWords;
  let tone: "" | "ok" | "warn" | "over" = "";
  let status = `${words} word${words === 1 ? "" : "s"}`;
  if (minWords !== undefined || maxWords !== undefined) {
    if (words === 0) status = `Aim for ${minWords ?? 0}${maxWords ? `–${maxWords}` : "+"} words`;
    else if (minWords !== undefined && words < minWords) {
      tone = "warn";
      status = `${words} words · ${minWords - words} to go`;
    } else if (maxWords !== undefined && words > maxWords) {
      tone = "over";
      status = `${words} words · ${words - maxWords} over limit`;
    } else {
      tone = "ok";
      status = `${words} words · looks great`;
    }
  }
  const pct = goal ? Math.min(1, words / goal) : 0;
  const R = 8;
  const C = 2 * Math.PI * R;

  const visibleGroups = GROUPS.map((g) => ({ ...g, tools: g.tools.filter((t) => full_ || BASIC_TOOLS.has(t)) })).filter((g) => g.tools.length > 0);

  return (
    <div className={`rte${full ? " is-full" : ""}`} onKeyDown={onKeyDown}>
      <div className="rte-bar">
        <div className="rte-tools" role="toolbar" aria-label="Formatting">
          {visibleGroups.map((g, gi) => (
            <div className="rte-group" key={gi}>
              {g.tools.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`rte-btn${active.has(t) ? " is-on" : ""}`}
                  title={TITLE[t]}
                  aria-label={TITLE[t]}
                  aria-pressed={active.has(t)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => run(t)}
                >
                  <Glyph tool={t} />
                </button>
              ))}
            </div>
          ))}
          <div className="rte-group">
            <EmojiPicker onPick={insertText} />
            {full_ && (
              <button type="button" className="rte-btn" title={TITLE.clear} aria-label={TITLE.clear} onMouseDown={(e) => e.preventDefault()} onClick={() => run("clear")}>
                <Glyph tool="clear" />
              </button>
            )}
          </div>
          {templates.length > 0 && (
            <div className="rte-menu" ref={menuRef}>
              <button type="button" className="rte-chip" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
                <Icon name="agreement" size={13} /> Templates
                <Icon name="chevronDown" size={11} />
              </button>
              {menu && (
                <div className="rte-pop rte-templates" role="menu">
                  <div className="rte-pop-head">Start from a template</div>
                  {templates.map((t) => (
                    <button type="button" key={t.label} role="menuitem" onClick={() => insertTemplate(t)}>
                      <span className="rte-tpl-ic">
                        <Icon name="agreement" size={14} />
                      </span>
                      <span>
                        <b>{t.label}</b>
                        <small>{plainText(t.text).replace(/\s+/g, " ").slice(0, 64)}…</small>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="rte-right">
          <button type="button" className="rte-btn" title={full ? "Exit full screen (Esc)" : "Full screen"} aria-label={full ? "Exit full screen" : "Full screen"} onClick={() => setFull((f) => !f)}>
            {full ? (
              <Icon name="close" size={14} />
            ) : (
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
              </svg>
            )}
          </button>
        </div>
      </div>

      <div className="rte-body">
        <div className="rte-pane rte-write">
          <AiTextarea
            ref={ref}
            id={id}
            name={name}
            rows={rows}
            required={required}
            maxLength={maxLength}
            placeholder={placeholder ? `${placeholder}${full_ ? "  (type / for quick insert)" : ""}` : undefined}
            defaultValue={controlled ?? defaultValue}
            aiContext={aiContext}
            aiLabel={aiLabel}
            suggest={suggest}
            onInput={(e) => onInput(e.currentTarget)}
            onSelect={refreshActive}
            onClick={refreshActive}
            onBlur={() => setTimeout(() => setSlash(null), 150)}
          />
          {slash && shown.length > 0 && (
            <div className="rte-pop rte-slash" role="listbox" aria-label="Quick insert">
              <div className="rte-pop-head">Quick insert</div>
              {shown.map((item, i) => (
                <button
                  type="button"
                  key={item.key}
                  role="option"
                  aria-selected={i === slash.index}
                  className={i === slash.index ? "is-on" : ""}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setSlash({ ...slash, index: i })}
                  onClick={() => chooseSlash(item)}
                >
                  <span className="rte-slash-ic">
                    <SlashIcon kind={item.kind} />
                  </span>
                  <span>
                    <b>{item.label}</b>
                    <small>{item.sub}</small>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rte-foot">
        <span className={`rte-count${tone ? ` is-${tone}` : ""}`}>
          {goal ? (
            <svg className="rte-ring" viewBox="0 0 20 20" width="18" height="18" aria-hidden>
              <circle cx="10" cy="10" r={R} className="rte-ring-bg" />
              <circle cx="10" cy="10" r={R} className="rte-ring-fg" strokeDasharray={`${(pct * C).toFixed(2)} ${C.toFixed(2)}`} transform="rotate(-90 10 10)" />
            </svg>
          ) : null}
          {status}
        </span>
        <span className="rte-meta">
          {chars} chars · {words ? `${minutes} min read` : "—"}
          {full_ && (
            <span className="rte-hint">
              · Type <kbd>/</kbd> for quick insert
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
