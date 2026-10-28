"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { AGENT_LANGUAGES } from "@/lib/languages";

// A dropdown that takes several languages: the chosen ones sit in the box as chips
// (each with an ×), the list below has a search box and a tick for every language picked.
export function LanguageSelect({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const away = (e: MouseEvent) => root.current && !root.current.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, []);

  const toggle = (l: string) => onChange(value.includes(l) ? value.filter((x) => x !== l) : [...value, l]);
  const q = query.trim().toLowerCase();
  const shown = AGENT_LANGUAGES.filter((l) => !q || l.toLowerCase().includes(q));

  return (
    <div className="agf-lang" ref={root}>
      <div className="agf-lang-box" onClick={() => setOpen(true)}>
        {value.length === 0 && <span className="agf-lang-ph">Select languages</span>}
        {value.map((l) => (
          <span key={l} className="agf-lang-chip">
            {l}
            <button
              type="button"
              aria-label={`Remove ${l}`}
              onClick={(e) => {
                e.stopPropagation();
                toggle(l);
              }}
            >
              <Icon name="close" size={10} />
            </button>
          </span>
        ))}
        <button
          type="button"
          className="agf-lang-toggle"
          aria-label="Show languages"
          aria-expanded={open}
          onClick={(e) => {
            e.stopPropagation();
            setOpen((o) => !o);
          }}
        >
          <Icon name="chevronDown" size={14} />
        </button>
      </div>
      {open && (
        <div className="agf-lang-menu" role="listbox" aria-multiselectable>
          <label className="agf-lang-search">
            <Icon name="search" size={13} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a language" autoFocus />
          </label>
          <div className="agf-lang-list">
            {shown.length === 0 && <div className="agf-lang-none">No matching language</div>}
            {shown.map((l) => (
              <button type="button" key={l} role="option" aria-selected={value.includes(l)} className={value.includes(l) ? "on" : ""} onClick={() => toggle(l)}>
                <span>{l}</span>
                {value.includes(l) && <Icon name="check" size={13} />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
