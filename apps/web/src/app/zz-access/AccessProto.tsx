"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons/Icon";

type Mode = "free" | "credits" | "off";
type Portal = "creator" | "brand" | "agency";
interface Row {
  key: string;
  title: string;
  note: string;
  mode: Mode;
  credits: number;
}

const creatorRows: Row[] = [
  { key: "c1", title: "Search campaigns", note: "Screen · one-time unlock", mode: "free", credits: 0 },
  { key: "c2", title: "Reveal brand — paid campaigns", note: "Lock point · per campaign", mode: "credits", credits: 2 },
  { key: "c3", title: "Apply to a campaign", note: "Lock point · per application", mode: "free", credits: 0 },
  { key: "c4", title: "AI Studio — Captions", note: "Action · per use", mode: "credits", credits: 1 },
  { key: "c5", title: "Media kit builder", note: "Screen · one-time unlock", mode: "free", credits: 0 },
  { key: "c6", title: "Wallet withdrawals", note: "Action · per use", mode: "off", credits: 0 },
];
const brandRows: Row[] = [
  { key: "b1", title: "Search creators", note: "Screen · one-time unlock", mode: "free", credits: 0 },
  { key: "b2", title: "Unlock creator identity", note: "Lock point · per creator", mode: "credits", credits: 5 },
  { key: "b3", title: "Create a campaign", note: "Action · per use", mode: "credits", credits: 3 },
  { key: "b4", title: "WhatsApp marketing", note: "Screen · one-time unlock", mode: "credits", credits: 20 },
  { key: "b5", title: "Email marketing", note: "Screen · one-time unlock", mode: "free", credits: 0 },
  { key: "b6", title: "AI Studio — Ad copy", note: "Action · per use", mode: "credits", credits: 2 },
  { key: "b7", title: "Export reports", note: "Action · per use", mode: "free", credits: 0 },
];
// Agency starts as a copy of Brand; these are the ones an admin changed for agencies.
const agencyRows: Row[] = brandRows.map((r) => {
  if (r.key === "b2") return { ...r, credits: 4 };
  if (r.key === "b4") return { ...r, mode: "free" as Mode, credits: 0 };
  if (r.key === "b7") return { ...r, mode: "credits" as Mode, credits: 1 };
  return r;
});

const META: Record<Portal, { label: string; blurb: string; icon: "creators" | "building" | "brands"; ac: string }> = {
  creator: { label: "Creator Portal", blurb: "What creators can use, and what it costs them", icon: "creators", ac: "#d9a856" },
  brand: { label: "Brand Portal", blurb: "What brands and agents can use, and what it costs them", icon: "building", ac: "#3b82f6" },
  agency: { label: "Agency Portal", blurb: "What agencies can use, and what it costs them", icon: "brands", ac: "var(--color-gold)" },
};
const ORDER: Portal[] = ["creator", "brand", "agency"];

const count = (rows: Row[], m: Mode) => rows.filter((r) => r.mode === m).length;
const same = (a: Row, b: Row) => a.mode === b.mode && (a.mode !== "credits" || a.credits === b.credits);
const label = (r: Row) => (r.mode === "free" ? "Free" : r.mode === "off" ? "Off" : `${r.credits} credits`);

function Donut({ free, credits, off }: { free: number; credits: number; off: number }) {
  const total = Math.max(1, free + credits + off);
  const C = 2 * Math.PI * 26;
  const parts = [
    { v: free, c: "var(--color-success, #16a34a)" },
    { v: credits, c: "var(--color-gold)" },
    { v: off, c: "var(--color-muted)" },
  ];
  const starts = parts.map((_, i) => parts.slice(0, i).reduce((s, p) => s + p.v, 0));
  return (
    <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden>
      <circle cx="32" cy="32" r="26" fill="none" stroke="var(--color-border)" strokeWidth="8" />
      {parts.map((p, i) =>
        p.v > 0 ? (
          <circle
            key={i}
            cx="32"
            cy="32"
            r="26"
            fill="none"
            stroke={p.c}
            strokeWidth="8"
            strokeDasharray={`${(p.v / total) * C - 1.5} ${C}`}
            strokeDashoffset={-(starts[i] / total) * C}
            transform="rotate(-90 32 32)"
          />
        ) : null,
      )}
      <text x="32" y="36" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--color-text)">
        {free + credits + off}
      </text>
    </svg>
  );
}

export function AccessProto() {
  const [look, setLook] = useState<"current" | "new">("new");
  const [portal, setPortal] = useState<Portal>("agency");
  const [data, setData] = useState<Record<Portal, Row[]>>({ creator: creatorRows, brand: brandRows, agency: agencyRows });

  const [dark, setDark] = useState(true);
  // The prototype opens in the dark theme whatever the browser remembers; this never touches the saved preference.
  useEffect(() => {
    if (dark) document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", "light");
  }, [dark]);

  const rows = data[portal];
  const m = META[portal];
  const differs = (p: Portal) => (p === "agency" ? data.agency.filter((r, i) => !same(r, data.brand[i])).length : 0);

  function patch(i: number, next: Partial<Row>) {
    setData((d) => ({ ...d, [portal]: d[portal].map((r, n) => (n === i ? { ...r, ...next } : r)) }));
  }

  return (
    <div className="ac">
      <header className="ac-head">
        <div>
          <span className="ac-proto">PROTOTYPE · sample data, nothing is saved</span>
          <h2>Access Control</h2>
          <p>Decide what every portal function costs. Free, Credits or Off, enforced on the server.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <div className="ac-seg" role="group" aria-label="Theme">
            <button type="button" className={dark ? "on" : ""} onClick={() => setDark(true)}>
              Dark
            </button>
            <button type="button" className={!dark ? "on" : ""} onClick={() => setDark(false)}>
              Light
            </button>
          </div>
          <div className="ac-seg" role="group" aria-label="Look">
            <button type="button" className={look === "current" ? "on" : ""} onClick={() => setLook("current")}>
              Current look
            </button>
            <button type="button" className={look === "new" ? "on" : ""} onClick={() => setLook("new")}>
              Proposed look
            </button>
          </div>
        </div>
      </header>

      {look === "current" ? (
        <div className="ac-old">
          {ORDER.map((p) => (
            <button type="button" key={p} className={`ac-old-tab${portal === p ? " on" : ""}`} onClick={() => setPortal(p)}>
              <span className="ac-old-ic">
                <Icon name={META[p].icon} size={16} />
              </span>
              <span>
                <b>{META[p].label}</b>
                <small>{META[p].blurb}</small>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="ac-cards" role="tablist">
          {ORDER.map((p) => {
            const r = data[p];
            const tot = r.length;
            const d = differs(p);
            return (
              <button type="button" role="tab" aria-selected={portal === p} key={p} className={`ac-card${portal === p ? " on" : ""}`} style={{ "--ac": META[p].ac } as React.CSSProperties} onClick={() => setPortal(p)}>
                <span className="ac-card-top">
                  <span className="ac-tile">
                    <Icon name={META[p].icon} size={19} />
                  </span>
                  <span className="ac-card-title">
                    <b>{META[p].label}</b>
                    <small>{META[p].blurb}</small>
                  </span>
                  {p === "agency" && d > 0 && <em className="ac-diff">{d} differ from Brand</em>}
                </span>
                <span className="ac-bar" aria-hidden>
                  <i style={{ width: `${(count(r, "free") / tot) * 100}%` }} className="free" />
                  <i style={{ width: `${(count(r, "credits") / tot) * 100}%` }} className="cr" />
                  <i style={{ width: `${(count(r, "off") / tot) * 100}%` }} className="off" />
                </span>
                <span className="ac-chips">
                  <span>
                    <i className="free" /> {count(r, "free")} Free
                  </span>
                  <span>
                    <i className="cr" /> {count(r, "credits")} Credits
                  </span>
                  <span>
                    <i className="off" /> {count(r, "off")} Off
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      <section className="ac-panel" style={{ "--ac": m.ac } as React.CSSProperties}>
        <div className="ac-panel-head">
          <div className="ac-panel-title">
            <Donut free={count(rows, "free")} credits={count(rows, "credits")} off={count(rows, "off")} />
            <div>
              <h3>{m.label}</h3>
              <p>
                {portal === "agency"
                  ? "Starts from the Brand Portal. Change a row and it applies to agencies only."
                  : portal === "brand"
                    ? "Applies to brands and agents. Agencies follow it unless changed on their own tab."
                    : "Applies to every creator account."}
              </p>
            </div>
          </div>
          <div className="ac-panel-actions">
            {portal === "agency" && (
              <button type="button" className="ac-btn" disabled={differs("agency") === 0} onClick={() => setData((d) => ({ ...d, agency: d.brand.map((r) => ({ ...r })) }))}>
                Reset to Brand
              </button>
            )}
            <button type="button" className="ac-btn gold">
              Save changes
            </button>
          </div>
        </div>

        <div className="ac-table">
          <div className="ac-row ac-row-head">
            <span>Function</span>
            <span>Setting</span>
            <span className="r">Credits</span>
            {portal === "agency" && <span>Brand Portal</span>}
          </div>
          {rows.map((r, i) => {
            const base = portal === "agency" ? data.brand[i] : null;
            const changed = base ? !same(r, base) : false;
            return (
              <div className={`ac-row${changed ? " changed" : ""}`} key={r.key}>
                <span className="ac-fn">
                  <b>
                    {changed && <i className="ac-dot" title="Differs from Brand Portal" />}
                    {r.title}
                  </b>
                  <small>{r.note}</small>
                </span>
                <span className="ac-modes" role="group">
                  {(["free", "credits", "off"] as Mode[]).map((md) => (
                    <button type="button" key={md} className={`${md}${r.mode === md ? " on" : ""}`} onClick={() => patch(i, { mode: md, credits: md === "credits" ? r.credits || 1 : 0 })}>
                      {md === "free" ? "Free" : md === "credits" ? "Credits" : "Off"}
                    </button>
                  ))}
                </span>
                <span className="r">
                  <input type="number" min={0} disabled={r.mode !== "credits"} value={r.mode === "credits" ? r.credits : ""} placeholder="–" onChange={(e) => patch(i, { credits: Math.max(0, Number(e.target.value) || 0) })} />
                </span>
                {base && <span className={`ac-tag${changed ? " diff" : ""}`}>{changed ? `Brand: ${label(base)}` : "Same as Brand"}</span>}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
