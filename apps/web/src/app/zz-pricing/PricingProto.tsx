"use client";

import { useRef, useState, useEffect } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";

// Prototype: Admin → Credits & Commission with
//   1. KPI strip with sparklines and count-up numbers
//   2. pricing-style package cards (credits as the hero, savings badge, ribbon, tier colours,
//      drag to reorder, inline active switch with Undo)
//   3. edit in a side drawer with a live "how users see it" preview
//   4. a commission simulator (type a deal amount, see who gets what)
// All numbers are sample data.

type Tag = "" | "popular" | "value" | "savings";
interface Pack {
  id: string;
  label: string;
  credits: number;
  price: number;
  tag: Tag;
  audience: "Everyone" | "Brands" | "Creators";
  active: boolean;
  sold: number;
  trend: number[];
}

const TIER: { icon: IconName; color: string }[] = [
  { icon: "coin", color: "#c9a25a" },
  { icon: "rocket", color: "#d9a856" },
  { icon: "star", color: "#f4c15d" },
  { icon: "building", color: "#ffd978" },
];
const TAGS: { key: Tag; label: string }[] = [
  { key: "", label: "No tag" },
  { key: "popular", label: "Most Popular" },
  { key: "value", label: "Best Value" },
  { key: "savings", label: "Max Savings" },
];
const tagLabel = (t: Tag) => TAGS.find((x) => x.key === t)?.label ?? "";

const START: Pack[] = [
  { id: "starter", label: "Starter Pack", credits: 50, price: 21.96, tag: "", audience: "Everyone", active: true, sold: 64, trend: [3, 5, 4, 7, 6, 9, 8, 11] },
  { id: "growth", label: "Growth Pack", credits: 120, price: 43.96, tag: "popular", audience: "Everyone", active: true, sold: 142, trend: [4, 6, 9, 8, 12, 14, 13, 18] },
  { id: "pro", label: "Pro Pack", credits: 300, price: 96.76, tag: "value", audience: "Everyone", active: true, sold: 71, trend: [2, 3, 3, 5, 6, 6, 8, 9] },
  { id: "agency", label: "Agency Pack", credits: 600, price: 175.96, tag: "savings", audience: "Brands", active: true, sold: 23, trend: [1, 1, 2, 2, 3, 3, 4, 5] },
];

const UNLOCKS = [
  { label: "Unlock a creator profile", cost: 5, icon: "creators" as IconName },
  { label: "Reveal a brand identity", cost: 3, icon: "eye" as IconName },
  { label: "Send a campaign application", cost: 1, icon: "send" as IconName },
  { label: "Share chat contact details", cost: 2, icon: "chat" as IconName },
  { label: "One AI content generation", cost: 4, icon: "ai" as IconName },
];

const money = (n: number) => `AED ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const perCredit = (p: Pack) => p.price / p.credits;

/** Counts up to `to` once when the page opens. */
function useCountUp(to: number, ms = 900) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    let start = 0;
    const tick = (t: number) => {
      start ||= t;
      const k = Math.min(1, (t - start) / ms);
      setV(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return v;
}

function Spark({ data, color = "var(--color-gold)", w = 84, h = 28 }: { data: number[]; color?: string; w?: number; h?: number }) {
  const max = Math.max(...data);
  const min = Math.min(...data);
  const pts = data.map((d, i) => `${(i / (data.length - 1)) * w},${h - 3 - ((d - min) / Math.max(1, max - min)) * (h - 6)}`).join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <defs>
        <linearGradient id={`g-${data.join("")}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.35" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polyline points={`0,${h} ${pts} ${w},${h}`} fill={`url(#g-${data.join("")})`} stroke="none" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Kpi({ label, value, prefix = "", suffix = "", decimals = 0, delta, trend, icon }: { label: string; value: number; prefix?: string; suffix?: string; decimals?: number; delta: string; trend: number[]; icon: IconName }) {
  const v = useCountUp(value);
  return (
    <div className="pp-kpi">
      <span className="pp-kpi-ic">
        <Icon name={icon} size={16} />
      </span>
      <div>
        <small>{label}</small>
        <b>
          {prefix}
          {v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
          {suffix}
        </b>
        <em className="up">
          <Icon name="trendUp" size={11} /> {delta}
        </em>
      </div>
      <Spark data={trend} />
    </div>
  );
}

function PackCard({
  p,
  index,
  base,
  totalSold,
  dragging,
  onToggle,
  onEdit,
  onDragStart,
  onDrop,
}: {
  p: Pack;
  index: number;
  base: Pack;
  totalSold: number;
  dragging: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDragStart: () => void;
  onDrop: () => void;
}) {
  const tier = TIER[index % TIER.length];
  const save = p.id === base.id ? 0 : Math.round((1 - perCredit(p) / perCredit(base)) * 100);
  const share = totalSold ? Math.round((p.sold / totalSold) * 100) : 0;
  return (
    <article
      className={`pp-card${p.tag === "popular" ? " featured" : ""}${p.active ? "" : " off"}${dragging ? " dragging" : ""}`}
      style={{ ["--tier" as string]: tier.color, animationDelay: `${index * 70}ms` }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      {p.tag && (
        <span className={`pp-ribbon ${p.tag}`}>
          <Icon name={p.tag === "popular" ? "star" : p.tag === "value" ? "trendUp" : "target"} size={11} /> {tagLabel(p.tag)}
        </span>
      )}
      <header>
        <span className="pp-drag" draggable onDragStart={onDragStart} title="Drag to reorder" aria-label="Drag to reorder">
          <i />
          <i />
          <i />
        </span>
        <span className="pp-tier">
          <Icon name={tier.icon} size={18} />
        </span>
        <div className="pp-name">
          <b>{p.label}</b>
          <small>For {p.audience}</small>
        </div>
        <button type="button" role="switch" aria-checked={p.active} aria-label={`${p.active ? "Hide" : "Show"} ${p.label}`} className={`pp-switch${p.active ? " on" : ""}`} onClick={onToggle}>
          <i />
        </button>
      </header>

      <div className="pp-hero">
        <strong>{p.credits.toLocaleString("en-US")}</strong>
        <span>credits</span>
      </div>
      <div className="pp-price">
        <b>{money(p.price)}</b>
        {save > 0 && <span className="pp-save">Save {save}%</span>}
      </div>
      <div className="pp-per">{money(perCredit(p))} per credit</div>

      <div className="pp-sales">
        <div>
          <small>
            Sold <b>{p.sold}</b> · {share}% of sales
          </small>
          <div className="pp-bar">
            <i style={{ width: `${share}%` }} />
          </div>
        </div>
        <Spark data={p.trend} color="var(--tier)" w={64} h={26} />
      </div>

      <footer>
        <span className="pp-meta">
          <Icon name="clock" size={12} /> Edited by Admin · 2 days ago
        </span>
        <button type="button" className="pp-btn" onClick={onEdit}>
          <Icon name="edit" size={13} /> Edit
        </button>
      </footer>
    </article>
  );
}

function Donut({ parts }: { parts: { value: number; color: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const r = 52;
  const c = 2 * Math.PI * r;
  // Where each slice starts, worked out up front (no reassigning while rendering).
  const starts = parts.map((_, i) => parts.slice(0, i).reduce((s, p) => s + (p.value / total) * c, 0));
  return (
    <svg width="148" height="148" viewBox="0 0 148 148" aria-hidden>
      <circle cx="74" cy="74" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="16" />
      {parts.map((p, i) => (
        <circle
          key={i}
          cx="74"
          cy="74"
          r={r}
          fill="none"
          stroke={p.color}
          strokeWidth="16"
          strokeDasharray={`${Math.max(0, (p.value / total) * c - 2)} ${c}`}
          strokeDashoffset={-starts[i]}
          transform="rotate(-90 74 74)"
          style={{ transition: "stroke-dasharray .5s ease, stroke-dashoffset .5s ease" }}
        />
      ))}
    </svg>
  );
}

export function PricingProto() {
  const [packs, setPacks] = useState<Pack[]>(START);
  const [edit, setEdit] = useState<Pack | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const timer = useRef<number | null>(null);
  const [deal, setDeal] = useState(1000);
  const [creatorPct, setCreatorPct] = useState(10);
  const [brandPct, setBrandPct] = useState(1);

  const flash = (text: string, undo?: () => void) => {
    if (timer.current) window.clearTimeout(timer.current);
    setToast({ text, undo });
    timer.current = window.setTimeout(() => setToast(null), 4500);
  };

  const base = packs[0];
  const totalSold = packs.reduce((s, p) => s + p.sold, 0);
  const revenue = packs.reduce((s, p) => s + p.sold * p.price, 0);
  const creditsSold = packs.reduce((s, p) => s + p.sold * p.credits, 0);
  const best = [...packs].sort((a, b) => b.sold - a.sold)[0];
  const avg = revenue / Math.max(1, creditsSold);

  function toggle(id: string) {
    const prev = packs;
    const next = packs.map((p) => (p.id === id ? { ...p, active: !p.active } : p));
    setPacks(next);
    const p = next.find((x) => x.id === id)!;
    flash(`${p.label} is now ${p.active ? "visible to users" : "hidden"}.`, () => setPacks(prev));
  }

  function drop(targetId: string) {
    if (!dragId || dragId === targetId) return setDragId(null);
    const prev = packs;
    const from = packs.findIndex((p) => p.id === dragId);
    const to = packs.findIndex((p) => p.id === targetId);
    const next = [...packs];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setPacks(next);
    setDragId(null);
    flash("Order updated. Users see packages in this order.", () => setPacks(prev));
  }

  function save() {
    if (!edit) return;
    const prev = packs;
    setPacks((list) => list.map((p) => (p.id === edit.id ? edit : p)));
    flash(`${edit.label} saved.`, () => setPacks(prev));
    setEdit(null);
  }

  // Commission simulator: the brand pays the deal plus its fee; the creator gets the deal minus theirs.
  const brandFee = (deal * brandPct) / 100;
  const creatorFee = (deal * creatorPct) / 100;
  const brandPays = deal + brandFee;
  const creatorGets = deal - creatorFee;
  const earn = brandFee + creatorFee;

  return (
    <div className="pp">
      <header className="pp-head">
        <div>
          <span className="pp-proto">Prototype · sample data</span>
          <h2>Credits &amp; Commission</h2>
          <p>What users pay for credits, and how BrandGills earns on every collaboration.</p>
        </div>
        <button type="button" className="pp-primary" onClick={() => flash("New package form opens here.")}>
          <Icon name="plus" size={15} /> New package
        </button>
      </header>

      <section className="pp-kpis" aria-label="Credit sales this month">
        <Kpi label="Revenue this month" value={revenue} prefix="AED " decimals={0} delta="+18% vs last month" trend={[8, 11, 10, 14, 13, 17, 16, 21]} icon="dirham" />
        <Kpi label="Credits sold" value={creditsSold} delta="+22% vs last month" trend={[5, 6, 8, 7, 11, 12, 14, 16]} icon="coin" />
        <Kpi label="Avg price / credit" value={avg} prefix="AED " decimals={2} delta="−3% (bigger packs)" trend={[9, 9, 8, 8, 7, 7, 7, 6]} icon="target" />
        <div className="pp-kpi best">
          <span className="pp-kpi-ic">
            <Icon name="star" size={16} />
          </span>
          <div>
            <small>Best seller</small>
            <b>{best.label}</b>
            <em className="up">
              {best.sold} sold · {Math.round((best.sold / totalSold) * 100)}% of sales
            </em>
          </div>
        </div>
      </section>

      <div className="pp-grid">
        <section>
          <div className="pp-sec">
            <div>
              <h3>Credit packages</h3>
              <p>
                Shown on every user&apos;s Wallet → Buy Credits. {packs.filter((p) => p.active).length} of {packs.length} active. Drag ⠿ to reorder.
              </p>
            </div>
          </div>
          <div className="pp-packs">
            {packs.map((p, i) => (
              <PackCard key={p.id} p={p} index={i} base={base} totalSold={totalSold} dragging={dragId === p.id} onToggle={() => toggle(p.id)} onEdit={() => setEdit({ ...p })} onDragStart={() => setDragId(p.id)} onDrop={() => drop(p.id)} />
            ))}
          </div>
        </section>

        <aside className="pp-side">
          <div className="pp-panel">
            <div className="pp-panel-head">
              <span className="pp-ic">
                <Icon name="lock" size={15} />
              </span>
              <div>
                <b>What credits unlock</b>
                <small>Live from Access Control</small>
              </div>
            </div>
            <ul className="pp-unlocks">
              {UNLOCKS.map((u) => (
                <li key={u.label}>
                  <span className="pp-ic sm">
                    <Icon name={u.icon} size={13} />
                  </span>
                  <span>{u.label}</span>
                  <b>
                    {u.cost} <small>cr</small>
                  </b>
                </li>
              ))}
            </ul>
            <button type="button" className="pp-link" onClick={() => flash("Opens Access Control.")}>
              Manage in Access Control <Icon name="arrowRight" size={13} />
            </button>
          </div>
        </aside>
      </div>

      <section className="pp-comm">
        <div className="pp-sec">
          <div>
            <h3>Commission &amp; payouts</h3>
            <p>Change a fee and see exactly what it does to a real deal.</p>
          </div>
        </div>
        <div className="pp-comm-grid">
          <div className="pp-panel">
            <div className="pp-panel-head">
              <span className="pp-ic">
                <Icon name="dirham" size={15} />
              </span>
              <div>
                <b>Platform fees</b>
                <small>Simulator · nothing is saved</small>
              </div>
            </div>
            <div className="pp-sim-inputs">
              <label>
                Deal amount (AED)
                <input type="number" min={0} value={deal} onChange={(e) => setDeal(Math.max(0, Number(e.target.value) || 0))} />
              </label>
              <label>
                Creator fee %
                <input type="number" min={0} max={50} step={0.5} value={creatorPct} onChange={(e) => setCreatorPct(Math.min(50, Math.max(0, Number(e.target.value) || 0)))} />
              </label>
              <label>
                Brand fee %
                <input type="number" min={0} max={50} step={0.5} value={brandPct} onChange={(e) => setBrandPct(Math.min(50, Math.max(0, Number(e.target.value) || 0)))} />
              </label>
            </div>
            <div className="pp-sim">
              <div className="pp-donut">
                <Donut
                  parts={[
                    { value: creatorGets, color: "#27d59a" },
                    { value: earn, color: "#d9a856" },
                  ]}
                />
                <div>
                  <small>We earn</small>
                  <b>{money(earn)}</b>
                </div>
              </div>
              <ul className="pp-split">
                <li>
                  <i style={{ background: "#2386e8" }} />
                  <span>Brand pays</span>
                  <b>{money(brandPays)}</b>
                </li>
                <li>
                  <i style={{ background: "#27d59a" }} />
                  <span>Creator receives</span>
                  <b>{money(creatorGets)}</b>
                </li>
                <li>
                  <i style={{ background: "#d9a856" }} />
                  <span>
                    BrandGills fee <small>({creatorPct}% + {brandPct}%)</small>
                  </span>
                  <b>{money(earn)}</b>
                </li>
              </ul>
            </div>
            <div className="pp-stack" aria-hidden>
              <i style={{ width: `${(creatorGets / brandPays) * 100}%`, background: "#27d59a" }} />
              <i style={{ width: `${(earn / brandPays) * 100}%`, background: "#d9a856" }} />
            </div>
            <div className="pp-panel-foot">
              <button type="button" className="pp-btn" onClick={() => flash("Fee changes are saved from here.")}>
                <Icon name="edit" size={13} /> Save fees
              </button>
            </div>
          </div>

          <div className="pp-panel">
            <div className="pp-panel-head">
              <span className="pp-ic">
                <Icon name="wallet" size={15} />
              </span>
              <div>
                <b>Payout rules</b>
                <small>When creators can withdraw</small>
              </div>
            </div>
            <ol className="pp-timeline">
              <li>
                <i />
                <div>
                  <b>Brand secures the funds</b>
                  <small>Money is held in escrow when the collaboration starts.</small>
                </div>
              </li>
              <li>
                <i />
                <div>
                  <b>Work approved</b>
                  <small>Brand approves the deliverables.</small>
                </div>
              </li>
              <li className="last">
                <i />
                <div>
                  <b>Creator can withdraw</b>
                  <small>
                    After <b className="inline">7 days</b>, minimum <b className="inline">AED 100</b>.
                  </small>
                </div>
              </li>
            </ol>
            <div className="pp-panel-foot">
              <button type="button" className="pp-btn" onClick={() => flash("Opens payout rules.")}>
                <Icon name="edit" size={13} /> Edit rules
              </button>
            </div>
          </div>
        </div>
      </section>

      {edit && (
        <div className="pp-overlay" onClick={() => setEdit(null)}>
          <aside className="pp-drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Edit ${edit.label}`}>
            <header>
              <div>
                <small>Edit package</small>
                <b>{edit.label}</b>
              </div>
              <button type="button" className="pp-x" onClick={() => setEdit(null)} aria-label="Close">
                <Icon name="close" size={16} />
              </button>
            </header>
            <div className="pp-drawer-body">
              <div className="pp-form">
                <label>
                  Package name
                  <input value={edit.label} onChange={(e) => setEdit({ ...edit, label: e.target.value })} />
                </label>
                <div className="two">
                  <label>
                    Credits
                    <input type="number" min={1} value={edit.credits} onChange={(e) => setEdit({ ...edit, credits: Math.max(1, Number(e.target.value) || 1) })} />
                  </label>
                  <label>
                    Price (AED)
                    <input type="number" min={0} step={0.01} value={edit.price} onChange={(e) => setEdit({ ...edit, price: Math.max(0, Number(e.target.value) || 0) })} />
                  </label>
                </div>
                <div className="two">
                  <label>
                    Badge
                    <select value={edit.tag} onChange={(e) => setEdit({ ...edit, tag: e.target.value as Tag })}>
                      {TAGS.map((t) => (
                        <option key={t.key} value={t.key}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    For
                    <select value={edit.audience} onChange={(e) => setEdit({ ...edit, audience: e.target.value as Pack["audience"] })}>
                      <option>Everyone</option>
                      <option>Brands</option>
                      <option>Creators</option>
                    </select>
                  </label>
                </div>
                <label className="pp-check">
                  <input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />
                  <span>
                    <b>Visible to users</b>
                    <small>Hidden packages can&apos;t be bought.</small>
                  </span>
                </label>
              </div>

              <div className="pp-preview">
                <small>How users see it · Wallet → Buy Credits</small>
                <div className={`pp-prev-card${edit.tag === "popular" ? " featured" : ""}`}>
                  {edit.tag && <span className={`pp-ribbon ${edit.tag}`}>{tagLabel(edit.tag)}</span>}
                  <div className="pp-hero">
                    <strong>{edit.credits.toLocaleString("en-US")}</strong>
                    <span>credits</span>
                  </div>
                  <div className="pp-price">
                    <b>{money(edit.price)}</b>
                    {edit.id !== base.id && perCredit(edit) < perCredit(base) && <span className="pp-save">Save {Math.round((1 - perCredit(edit) / perCredit(base)) * 100)}%</span>}
                  </div>
                  <div className="pp-per">{money(perCredit(edit))} per credit</div>
                  <button type="button" className="pp-primary block" tabIndex={-1}>
                    Buy credits
                  </button>
                </div>
              </div>
            </div>
            <footer>
              <button type="button" className="pp-btn" onClick={() => setEdit(null)}>
                Cancel
              </button>
              <button type="button" className="pp-primary" onClick={save}>
                <Icon name="check" size={14} /> Save changes
              </button>
            </footer>
          </aside>
        </div>
      )}

      {toast && (
        <div className="pp-toast" role="status">
          <Icon name="checkCircle" size={16} />
          <span>{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                toast.undo?.();
                setToast(null);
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
