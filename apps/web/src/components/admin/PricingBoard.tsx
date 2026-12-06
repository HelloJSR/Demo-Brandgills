"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { ADMIN_CURRENCY_CODE, fmtAdmin, fromAdmin, toAdmin } from "@/lib/format";
import { deletePackage, reorderPackages, saveCreditPackage, setPackageActive } from "@/app/admin/pricing/actions";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { PACKAGE_AUDIENCES, TAG_OPTIONS, audienceLabel, packageOffer, type PackageRow } from "@/app/admin/pricing/fields";
import { discountedPrice, type PackageDiscountType } from "@/app/admin/pricing/PackagePriceFields";
import type { PricingInsights } from "@/lib/admin/pricing-data";

// Admin → Credits & Commission: sales numbers, pricing-style package cards
// (drag to reorder, show/hide switch, edit in a side drawer with a live preview
// of what users see) and a fee simulator.

export interface UnlockLine {
  key: string;
  label: string;
  /** "5 cr", "Free" or "Open". */
  cost: string;
  icon: IconName;
}

const TIER: { icon: IconName; color: string }[] = [
  { icon: "coin", color: "#c9a25a" },
  { icon: "rocket", color: "#d9a856" },
  { icon: "star", color: "#f4c15d" },
  { icon: "building", color: "#ffd978" },
];
const RIBBON: Record<string, { cls: string; icon: IconName }> = {
  popular: { cls: "popular", icon: "star" },
  best_value: { cls: "value", icon: "trendUp" },
  max_savings: { cls: "savings", icon: "target" },
};
const tagLabel = (t: string | null) => TAG_OPTIONS.find((x) => x.value === (t ?? ""))?.label ?? "";
const perCredit = (p: Pick<PackageRow, "price_inr" | "credits">) => Number(p.price_inr) / Math.max(1, p.credits);
const saving = (p: Pick<PackageRow, "price_inr" | "credits">, base: Pick<PackageRow, "price_inr" | "credits"> | undefined) => (base && perCredit(base) > 0 && perCredit(p) < perCredit(base) ? Math.round((1 - perCredit(p) / perCredit(base)) * 100) : 0);

/** Counts up to `to` when the page opens. */
function useCountUp(to: number, ms = 800) {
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

function Spark({ data, color = "var(--color-gold)", w = 84, h = 28 }: { data: number[]; color?: string; w?: number; h?: number; id?: string }) {
  const max = Math.max(...data);
  const min = Math.min(...data);
  const flat = max === min;
  const pts = data.map((d, i) => `${(i / (data.length - 1)) * w},${flat ? h / 2 : h - 3 - ((d - min) / (max - min)) * (h - 6)}`).join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <polyline points={`0,${h} ${pts} ${w},${h}`} fill={color} fillOpacity="0.12" stroke="none" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Delta({ value, note = "vs previous 30 days" }: { value: number | null; note?: string }) {
  if (value === null) return <em className="flat">No earlier sales to compare</em>;
  return (
    <em className={value >= 0 ? "up" : "down"}>
      <Icon name={value >= 0 ? "trendUp" : "trendDown"} size={11} /> {value >= 0 ? "+" : ""}
      {value}% {note}
    </em>
  );
}

function Kpi({ label, value, text, icon, delta, trend, id }: { label: string; value: number; text: (v: number) => string; icon: IconName; delta: number | null; trend: number[]; id: string }) {
  const v = useCountUp(value);
  return (
    <div className="pp-kpi">
      <span className="pp-kpi-ic">
        <Icon name={icon} size={16} />
      </span>
      <div>
        <small>{label}</small>
        <b>{text(v)}</b>
        <Delta value={delta} />
      </div>
      <Spark data={trend} id={id} />
    </div>
  );
}

function Donut({ parts }: { parts: { value: number; color: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const r = 52;
  const c = 2 * Math.PI * r;
  // Where each slice starts, worked out up front.
  const starts = parts.map((_, i) => parts.slice(0, i).reduce((s, p) => s + (p.value / total) * c, 0));
  return (
    <svg width="148" height="148" viewBox="0 0 148 148" aria-hidden>
      <circle cx="74" cy="74" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="16" />
      {parts.map((p, i) => (
        <circle key={i} cx="74" cy="74" r={r} fill="none" stroke={p.color} strokeWidth="16" strokeDasharray={`${Math.max(0, (p.value / total) * c - 2)} ${c}`} strokeDashoffset={-starts[i]} transform="rotate(-90 74 74)" style={{ transition: "stroke-dasharray .5s ease, stroke-dashoffset .5s ease" }} />
      ))}
    </svg>
  );
}

function PackCard({
  p,
  index,
  base,
  sales,
  dragging,
  busy,
  onToggle,
  onEdit,
  onDelete,
  onDragStart,
  onDrop,
}: {
  p: PackageRow;
  index: number;
  base: PackageRow | undefined;
  sales: { sold: number; share: number; trend: number[] } | undefined;
  dragging: boolean;
  busy: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onDragStart: () => void;
  onDrop: () => void;
}) {
  const tier = TIER[index % TIER.length];
  const save = base && p.id !== base.id ? saving(p, base) : 0;
  const ribbon = p.tag ? RIBBON[p.tag] : null;
  return (
    <article className={`pp-card${p.tag === "popular" ? " featured" : ""}${p.active ? "" : " off"}${dragging ? " dragging" : ""}`} style={{ ["--tier" as string]: tier.color, animationDelay: `${index * 70}ms` }} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      {ribbon && p.tag && (
        <span className={`pp-ribbon ${ribbon.cls}`}>
          <Icon name={ribbon.icon} size={11} /> {tagLabel(p.tag)}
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
          <small>For {audienceLabel(p.audience)}</small>
        </div>
        <button type="button" role="switch" aria-checked={p.active} aria-label={`${p.active ? "Hide" : "Show"} ${p.label}`} className={`pp-switch${p.active ? " on" : ""}`} disabled={busy} onClick={onToggle}>
          <i />
        </button>
      </header>

      <div className="pp-hero">
        <strong>{p.credits.toLocaleString("en-US")}</strong>
        <span>credits</span>
      </div>
      <div className="pp-price">
        {Number(p.list_price_inr) > Number(p.price_inr) && <s className="pp-was">{fmtAdmin(Number(p.list_price_inr))}</s>}
        <b>{fmtAdmin(Number(p.price_inr))}</b>
        {save > 0 && <span className="pp-save">Save {save}%</span>}
      </div>
      <div className="pp-per">{fmtAdmin(perCredit(p))} per credit</div>

      <div className="pp-sales">
        <div>
          <small>{sales?.sold ? <><b>{sales.sold}</b> sold in 30 days · {sales.share}% of sales</> : "No sales in the last 30 days"}</small>
          <div className="pp-bar">
            <i style={{ width: `${sales?.share ?? 0}%` }} />
          </div>
        </div>
        <Spark data={sales?.trend ?? Array<number>(8).fill(0)} color="var(--tier)" w={64} h={26} id={p.id} />
      </div>

      <footer>
        <span className="pp-meta">{p.active ? <><Icon name="eye" size={12} /> Visible to users</> : <><Icon name="lock" size={12} /> Hidden</>}</span>
        <span style={{ display: "flex", gap: 6 }}>
          <button type="button" className="pp-btn pp-del" onClick={onDelete} disabled={busy} aria-label={`Delete ${p.label}`}>
            <Icon name="trash" size={13} /> Delete
          </button>
          <button type="button" className="pp-btn" onClick={onEdit}>
            <Icon name="edit" size={13} /> Edit
          </button>
        </span>
      </footer>
    </article>
  );
}

interface Draft {
  id: string | null;
  label: string;
  audience: string;
  credits: number;
  /** The actual price, in the admin currency, as typed. */
  price: number;
  /** An optional discount: a discount price (admin currency) or % off. */
  discountType: PackageDiscountType;
  discountValue: string;
  tag: string;
  active: boolean;
  sort_order: number;
}

export function PricingBoard({ packages, insights, unlocks, fees }: { packages: PackageRow[]; insights: PricingInsights; unlocks: UnlockLine[]; fees: { creatorPct: number; brandPct: number } }) {
  const router = useRouter();
  const [packs, setPacks] = useState<PackageRow[]>(packages);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; bad?: boolean; undo?: () => void } | null>(null);
  const timer = useRef<number | null>(null);
  const [busy, startBusy] = useTransition();
  const [confirm, confirmEl] = useConfirm();
  const [deal, setDeal] = useState(1000);
  const [creatorPct, setCreatorPct] = useState(fees.creatorPct);
  const [brandPct, setBrandPct] = useState(fees.brandPct);

  const flash = (text: string, opts: { bad?: boolean; undo?: () => void } = {}) => {
    if (timer.current) window.clearTimeout(timer.current);
    setToast({ text, ...opts });
    timer.current = window.setTimeout(() => setToast(null), 5000);
  };

  const base = packs[0];
  const best = insights.best;

  async function remove(p: PackageRow) {
    if (!(await confirm({ title: `Delete ${p.label}?`, message: "It disappears from Wallet → Buy Credits for good. Past purchases keep their own record. To take it off sale for a while, use the switch to hide it instead.", confirmLabel: "Delete package", tone: "danger", icon: "trash" }))) return;
    startBusy(async () => {
      const res = await deletePackage(p.id);
      if (res?.error) return flash(res.error, { bad: true });
      setPacks((list) => list.filter((x) => x.id !== p.id));
      flash(`${p.label} deleted.`);
      router.refresh();
    });
  }

  function toggle(p: PackageRow) {
    const prev = packs;
    setPacks((list) => list.map((x) => (x.id === p.id ? { ...x, active: !x.active } : x)));
    startBusy(async () => {
      const res = await setPackageActive(p.id, !p.active);
      if (res?.error) {
        setPacks(prev);
        return flash(res.error, { bad: true });
      }
      flash(`${p.label} is now ${p.active ? "hidden" : "visible to users"}.`, {
        undo: () => {
          setPacks(prev);
          startBusy(async () => {
            await setPackageActive(p.id, p.active);
            router.refresh();
          });
        },
      });
      router.refresh();
    });
  }

  function drop(targetId: string) {
    if (!dragId || dragId === targetId) return setDragId(null);
    const prev = packs;
    const next = [...packs];
    const [moved] = next.splice(
      next.findIndex((p) => p.id === dragId),
      1,
    );
    next.splice(
      next.findIndex((p) => p.id === targetId),
      0,
      moved,
    );
    setPacks(next);
    setDragId(null);
    startBusy(async () => {
      const res = await reorderPackages(next.map((p) => p.id));
      if (res?.error) {
        setPacks(prev);
        return flash(res.error, { bad: true });
      }
      flash("Order updated. Users see the packages in this order.", {
        undo: () => {
          setPacks(prev);
          startBusy(async () => {
            await reorderPackages(prev.map((p) => p.id));
            router.refresh();
          });
        },
      });
      router.refresh();
    });
  }

  const openNew = () => {
    setError("");
    setDraft({ id: null, label: "", audience: "all", credits: 100, price: 0, discountType: "none", discountValue: "", tag: "", active: true, sort_order: (Math.max(0, ...packs.map((p) => p.sort_order)) || 0) + 10 });
  };
  const openEdit = (p: PackageRow) => {
    setError("");
    const offer = packageOffer(p);
    setDraft({ id: p.id, label: p.label, audience: p.audience || "all", credits: p.credits, price: offer.actual, discountType: offer.type, discountValue: offer.value, tag: p.tag ?? "", active: p.active, sort_order: p.sort_order });
  };

  function save() {
    if (!draft) return;
    setError("");
    const fd = new FormData();
    fd.set("label", draft.label);
    fd.set("audience", draft.audience);
    fd.set("credits", String(draft.credits));
    fd.set("price", String(draft.price));
    fd.set("discount_type", draft.discountType);
    fd.set("discount_value", draft.discountValue);
    fd.set("tag", draft.tag);
    fd.set("sort_order", String(draft.sort_order));
    if (draft.active) fd.set("active", "on");
    startBusy(async () => {
      const res = await saveCreditPackage(draft.id, undefined, fd);
      if (res?.error) return setError(res.error);
      setDraft(null);
      flash(res?.success ?? "Saved.");
      router.refresh();
    });
  }

  // Fee simulator: the brand pays the deal plus its fee; the creator gets the deal minus theirs.
  const brandFee = (deal * brandPct) / 100;
  const creatorFee = (deal * creatorPct) / 100;
  const brandPays = deal + brandFee;
  const creatorGets = deal - creatorFee;
  const earn = brandFee + creatorFee;

  // What members pay: the discount price when it is valid, else the actual price.
  const draftPays = draft ? discountedPrice(draft.price, draft.discountType, draft.discountValue) : 0;
  const draftBad = !!draft && draft.discountType !== "none" && draft.discountValue.trim() !== "" && Number.isNaN(draftPays);
  const draftCharge = draft ? (Number.isNaN(draftPays) ? draft.price : draftPays) : 0;
  const previewSave = draft ? saving({ price_inr: fromAdmin(draftCharge), credits: draft.credits }, base && base.id !== draft.id ? base : undefined) : 0;

  return (
    <div className="pp">
      <header className="pp-head">
        <div>
          <h2>Credits &amp; Commission</h2>
          <p>What users pay for credits, and how BrandGills earns on every collaboration.</p>
        </div>
        <Link href="/admin/pricing/countries" className="pp-btn">
          <Icon name="globe" size={15} /> Country Pricing
        </Link>
        <button type="button" className="pp-primary" onClick={openNew}>
          <Icon name="plus" size={15} /> New package
        </button>
      </header>

      <section className="pp-kpis" aria-label="Credit sales, last 30 days">
        <Kpi id="rev" label="Revenue · last 30 days" value={Math.round(insights.revenueInr)} text={(v) => fmtAdmin(v)} delta={insights.revenueDelta} trend={insights.revenueTrend} icon="dirham" />
        <Kpi id="cr" label="Credits sold" value={insights.creditsSold} text={(v) => Math.round(v).toLocaleString("en-US")} delta={insights.creditsDelta} trend={insights.creditsTrend} icon="coin" />
        <Kpi id="avg" label="Avg price per credit" value={insights.avgPerCreditInr} text={(v) => fmtAdmin(v)} delta={insights.avgDelta} trend={insights.creditsTrend.map((c, i) => (c ? insights.revenueTrend[i] / c : 0))} icon="target" />
        <div className="pp-kpi best">
          <span className="pp-kpi-ic">
            <Icon name="star" size={16} />
          </span>
          <div>
            <small>Best seller</small>
            <b>{best ? best.label : "No sales yet"}</b>
            <em className="flat">{best ? `${best.sold} sold · ${best.share}% of pack sales` : "Sales show up here"}</em>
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
          {packs.length === 0 ? (
            <div className="pp-empty">
              <Icon name="coin" size={28} />
              <b>No credit packages yet</b>
              <p>Create one so users can buy credits.</p>
              <button type="button" className="pp-primary" onClick={openNew}>
                <Icon name="plus" size={15} /> New package
              </button>
            </div>
          ) : (
            <div className="pp-packs">
              {packs.map((p, i) => (
                <PackCard key={p.id} p={p} index={i} base={base} sales={insights.perPackage[p.id]} dragging={dragId === p.id} busy={busy} onToggle={() => toggle(p)} onEdit={() => openEdit(p)} onDelete={() => void remove(p)} onDragStart={() => setDragId(p.id)} onDrop={() => drop(p.id)} />
              ))}
            </div>
          )}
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
              {unlocks.map((u) => (
                <li key={u.key}>
                  <span className="pp-ic sm">
                    <Icon name={u.icon} size={13} />
                  </span>
                  <span>{u.label}</span>
                  <b>{u.cost}</b>
                </li>
              ))}
            </ul>
            <Link href="/admin/access" className="pp-link">
              Manage in Access Control <Icon name="arrowRight" size={13} />
            </Link>
          </div>
        </aside>
      </div>

      <section className="pp-comm">
        <div className="pp-sec">
          <div>
            <h3>Commission</h3>
            <p>Try a fee on a real-sized deal to see who gets what. The numbers below are only a simulation; change the saved fees with the button.</p>
          </div>
        </div>
        <div className="pp-panel">
          <div className="pp-panel-head">
            <span className="pp-ic">
              <Icon name="dirham" size={15} />
            </span>
            <div>
              <b>Platform fees</b>
              <small>
                Saved now: {fees.creatorPct}% from the creator, {fees.brandPct}% from the brand
              </small>
            </div>
          </div>
          <div className="pp-sim-inputs">
            <label>
              Deal amount ({ADMIN_CURRENCY_CODE})
              <input type="number" min={0} value={deal} onChange={(e) => setDeal(Math.max(0, Number(e.target.value) || 0))} />
            </label>
            <label>
              Creator fee %
              <input type="number" min={0} max={100} step={0.5} value={creatorPct} onChange={(e) => setCreatorPct(Math.min(100, Math.max(0, Number(e.target.value) || 0)))} />
            </label>
            <label>
              Brand fee %
              <input type="number" min={0} max={100} step={0.5} value={brandPct} onChange={(e) => setBrandPct(Math.min(100, Math.max(0, Number(e.target.value) || 0)))} />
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
                <b>{fmtMoney(earn)}</b>
              </div>
            </div>
            <ul className="pp-split">
              <li>
                <i style={{ background: "#2386e8" }} />
                <span>Brand secures</span>
                <b>{fmtMoney(brandPays)}</b>
              </li>
              <li>
                <i style={{ background: "#27d59a" }} />
                <span>Creator gets after withdrawal</span>
                <b>{fmtMoney(creatorGets)}</b>
              </li>
              <li>
                <i style={{ background: "#d9a856" }} />
                <span>
                  BrandGills fee{" "}
                  <small>
                    ({creatorPct}% + {brandPct}%)
                  </small>
                </span>
                <b>{fmtMoney(earn)}</b>
              </li>
            </ul>
          </div>
          <div className="pp-stack" aria-hidden>
            <i style={{ width: `${(creatorGets / (brandPays || 1)) * 100}%`, background: "#27d59a" }} />
            <i style={{ width: `${(earn / (brandPays || 1)) * 100}%`, background: "#d9a856" }} />
          </div>
          <div className="pp-panel-foot">
            <Link href="/admin/pricing/commission" className="pp-btn">
              <Icon name="edit" size={13} /> Change fees
            </Link>
            <Link href="/admin/pricing/payouts" className="pp-btn">
              <Icon name="wallet" size={13} /> Payout rules
            </Link>
          </div>
        </div>
      </section>

      {draft && (
        <div className="pp-overlay" onClick={() => !busy && setDraft(null)}>
          <aside className="pp-drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={draft.id ? "Edit package" : "New package"}>
            <header>
              <div>
                <small>{draft.id ? "Edit package" : "New package"}</small>
                <b>{draft.label || "Untitled package"}</b>
              </div>
              <button type="button" className="pp-x" onClick={() => setDraft(null)} aria-label="Close">
                <Icon name="close" size={16} />
              </button>
            </header>
            <div className="pp-drawer-body">
              <div className="pp-form">
                <label>
                  Package name
                  <input value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} placeholder="e.g. Growth Pack" />
                </label>
                <div className="two">
                  <label>
                    Credits
                    <input type="number" min={1} step={1} value={draft.credits} onChange={(e) => setDraft({ ...draft, credits: Math.max(1, Math.round(Number(e.target.value) || 1)) })} />
                  </label>
                  <label>
                    Actual price ({ADMIN_CURRENCY_CODE})
                    <input type="number" min={0} step={0.01} value={draft.price} onChange={(e) => setDraft({ ...draft, price: Math.max(0, Number(e.target.value) || 0) })} />
                  </label>
                </div>
                <div className="pp-disc">
                  <span className="pp-disc-l">Discount</span>
                  <div className="pkd">
                    <div className="pkd-seg" role="group" aria-label="Discount">
                      {(
                        [
                          ["none", "No discount"],
                          ["price", "Discount price"],
                          ["pct", "% off"],
                        ] as const
                      ).map(([k, label]) => (
                        <button key={k} type="button" className={draft.discountType === k ? "active" : ""} aria-pressed={draft.discountType === k} onClick={() => setDraft({ ...draft, discountType: k })}>
                          {label}
                        </button>
                      ))}
                    </div>
                    {draft.discountType !== "none" && (
                      <div className={`pbf-price pkd-val${draftBad ? " bad" : ""}`}>
                        <span className="pbf-cur">{draft.discountType === "pct" ? "%" : ADMIN_CURRENCY_CODE}</span>
                        <input
                          type="number"
                          min={0}
                          max={draft.discountType === "pct" ? 99.99 : undefined}
                          step={0.01}
                          value={draft.discountValue}
                          onChange={(e) => setDraft({ ...draft, discountValue: e.target.value })}
                          placeholder={draft.discountType === "pct" ? "e.g. 20" : "e.g. 399"}
                          aria-label={draft.discountType === "pct" ? "Discount (% off)" : `Discount price (${ADMIN_CURRENCY_CODE})`}
                        />
                      </div>
                    )}
                  </div>
                  {draftBad && <small className="pkd-bad">{draft.discountType === "pct" ? "Enter a % between 0 and 100." : "The discount price has to be lower than the actual price."}</small>}
                </div>
                <div className="two">
                  <label>
                    Tag
                    <select value={draft.tag} onChange={(e) => setDraft({ ...draft, tag: e.target.value })}>
                      {TAG_OPTIONS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Available to
                    <select value={draft.audience} onChange={(e) => setDraft({ ...draft, audience: e.target.value })}>
                      {PACKAGE_AUDIENCES.map((a) => (
                        <option key={a.value} value={a.value}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="pp-check">
                  <input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} />
                  <span>
                    <b>Visible to users</b>
                    <small>Hidden packages can&apos;t be bought.</small>
                  </span>
                </label>
              </div>

              <div className="pp-preview">
                <small>How users see it · Wallet → Buy Credits</small>
                <div className={`pp-prev-card${draft.tag === "popular" ? " featured" : ""}`}>
                  {draft.tag && <span className={`pp-ribbon ${RIBBON[draft.tag]?.cls ?? ""}`}>{tagLabel(draft.tag)}</span>}
                  <div className="pp-hero">
                    <strong>{draft.credits.toLocaleString("en-US")}</strong>
                    <span>credits</span>
                  </div>
                  <div className="pp-price">
                    {draftCharge < draft.price && <s className="pp-was">{fmtAdmin(fromAdmin(draft.price))}</s>}
                    <b>{fmtAdmin(fromAdmin(draftCharge))}</b>
                    {draftCharge < draft.price ? <span className="pp-save">{Math.round((1 - draftCharge / draft.price) * 100)}% off</span> : previewSave > 0 && <span className="pp-save">Save {previewSave}%</span>}
                  </div>
                  <div className="pp-per">{fmtAdmin(fromAdmin(draftCharge) / Math.max(1, draft.credits))} per credit</div>
                  <button type="button" className="pp-primary block" tabIndex={-1}>
                    Buy credits
                  </button>
                </div>
              </div>
              {error && <div className="pp-error">{error}</div>}
            </div>
            <footer>
              <button type="button" className="pp-btn" onClick={() => setDraft(null)} disabled={busy}>
                Cancel
              </button>
              <button type="button" className="pp-primary" onClick={save} disabled={busy}>
                <Icon name="check" size={14} /> {busy ? "Saving…" : draft.id ? "Save changes" : "Create package"}
              </button>
            </footer>
          </aside>
        </div>
      )}

      {toast && (
        <div className={`pp-toast${toast.bad ? " bad" : ""}`} role="status">
          <Icon name={toast.bad ? "warning" : "checkCircle"} size={16} />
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
      {confirmEl}
    </div>
  );
}

/** Money typed in the admin currency (the simulator works in it directly). */
function fmtMoney(n: number): string {
  return `${ADMIN_CURRENCY_CODE} ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
