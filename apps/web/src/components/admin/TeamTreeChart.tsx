"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { uiZoom } from "@/lib/ui-zoom";

// The sales Team Tree: an org chart under a BrandGills node, or a list. Every member is a
// round photo whose gold ring fills with this month's target, a rank pill (from team size),
// their name, code, place and a sales chip — hover it for a summary, click it (or the photo
// or name) for the full details panel. The chart can be dragged, zoomed, fitted and shown
// full screen; any branch can be opened or closed.

export interface TreeSale {
  ref: string;
  customer: string;
  /** Brand / Agency / Creator / On-site */
  customerType: string;
  item: string;
  amount: string;
  status: "pending" | "approved" | "paid";
  date: string;
  region: string | null;
  thisMonth: boolean;
}

export interface TreeStats {
  count: number;
  paidCount: number;
  revenue: string;
  paidRevenue: string;
}

export interface TreeNode {
  id: string;
  name: string;
  code: string | null;
  photo: string | null;
  place: string | null;
  joined: string;
  /** Own sales (pending, approved and paid). */
  sales: number;
  /** "AED 9.4K" for the chip. */
  revenueShort: string;
  all: TreeStats;
  month: TreeStats;
  /** Everything earned: own commission plus team commission. */
  commission: string;
  teamEarned: string;
  target: string | null;
  /** Share of this month's target reached (null = no target set); can pass 100. */
  monthPct: number | null;
  /** Latest sales first (up to 50). */
  salesList: TreeSale[];
  /** Where they sell: city (or country) → number of sales. */
  regions: { name: string; count: number }[];
  children: TreeNode[];
}

// Rank from team size (everyone below them, at any level).
const RANKS = [
  { min: 6, label: "Director" },
  { min: 3, label: "Manager" },
  { min: 1, label: "Partner" },
  { min: 0, label: "Associate" },
] as const;

const countAll = (n: TreeNode): number => n.children.reduce((s, c) => s + 1 + countAll(c), 0);
const depthOf = (nodes: TreeNode[]): number => (nodes.length ? 1 + Math.max(...nodes.map((n) => depthOf(n.children))) : 0);
const initials = (name: string) =>
  name
    .replace(/^@/, "")
    .split(/\s+/)
    .map((w) => w[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
const rankOf = (n: TreeNode) => RANKS.find((r) => countAll(n) >= r.min)!.label;
const isNew = (iso: string) => Date.now() - new Date(iso).getTime() <= 30 * 864e5;
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const STATUS_LABEL: Record<TreeSale["status"], string> = { pending: "In review", approved: "Approved", paid: "Paid" };

function Avatar({ node, className = "" }: { node: TreeNode; className?: string }) {
  return (
    <span className={`tt-av ${className}`}>
      {node.photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={node.photo} alt="" />
      ) : (
        initials(node.name)
      )}
    </span>
  );
}

function Rank({ node }: { node: TreeNode }) {
  const r = rankOf(node);
  return <span className={`tt-rk ${r.toLowerCase()}`}>{r}</span>;
}

function TreeMember({
  node,
  depth,
  open,
  onToggle,
  onOpen,
  onSalesHover,
}: {
  node: TreeNode;
  depth: number;
  open: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onSalesHover: (el: HTMLElement | null) => void;
}) {
  const team = countAll(node);
  const pct = node.monthPct;
  const fill = pct === null ? 0 : Math.max(4, Math.min(100, pct));
  return (
    <div className={`tt-node tt-l${Math.min(depth + 1, 3)}`}>
      <button type="button" className={`tt-photo${pct === null ? " none" : ""}`} style={{ ["--tt-pct" as string]: `${fill}%` }} onClick={onOpen} aria-label={`${node.name}: details`}>
        <Avatar node={node} />
        {pct !== null && pct >= 100 && (
          <span className="tt-done" title="Target reached">
            <Icon name="check" size={10} />
          </span>
        )}
        <Rank node={node} />
      </button>
      <button type="button" className="tt-name" onClick={onOpen}>
        <span>{node.name}</span>
        {isNew(node.joined) && <em className="tt-new">NEW</em>}
      </button>
      <span className="tt-sub">{[node.code, node.place].filter(Boolean).join(" · ") || "no code"}</span>
      <button
        type="button"
        className={`tt-chip${node.sales ? "" : " zero"}`}
        onClick={onOpen}
        onMouseEnter={(e) => onSalesHover(e.currentTarget)}
        onMouseLeave={() => onSalesHover(null)}
        onFocus={(e) => onSalesHover(e.currentTarget)}
        onBlur={() => onSalesHover(null)}
      >
        <Icon name="coin" size={12} />
        {node.sales} sale{node.sales === 1 ? "" : "s"}
        {node.sales > 0 && <span className="tt-chip-amt">· {node.revenueShort}</span>}
      </button>
      <span className={`tt-pct${pct !== null && pct >= 100 ? " hit" : ""}`}>{pct === null ? "No target set" : `${pct}% of this month's target`}</span>
      {team > 0 && (
        <button type="button" className={`tt-toggle${open ? "" : " closed"}`} onClick={onToggle} aria-expanded={open} aria-label={open ? `Hide ${node.name}'s team` : `Show ${node.name}'s team`}>
          {open ? <Icon name="minus" size={10} /> : <Icon name="plus" size={10} />}
          {open ? team : `${team} member${team === 1 ? "" : "s"}`}
        </button>
      )}
    </div>
  );
}

function Branch(props: {
  node: TreeNode;
  depth: number;
  collapsed: Set<string>;
  toggle: (id: string) => void;
  openDetails: (n: TreeNode) => void;
  hoverSales: (n: TreeNode, el: HTMLElement | null) => void;
}) {
  const { node, depth, collapsed, toggle, openDetails, hoverSales } = props;
  const open = !collapsed.has(node.id);
  return (
    <li>
      <TreeMember node={node} depth={depth} open={open} onToggle={() => toggle(node.id)} onOpen={() => openDetails(node)} onSalesHover={(el) => hoverSales(node, el)} />
      {open && node.children.length > 0 && (
        <ul>
          {node.children.map((k) => (
            <Branch key={k.id} {...props} node={k} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}

function SaleStatus({ status }: { status: TreeSale["status"] }) {
  return <span className={`tt-st ${status}`}>{STATUS_LABEL[status]}</span>;
}

/** Hover on a sales chip: the member's sales at a glance. */
function SalesSummary({ node }: { node: TreeNode }) {
  const pct = node.monthPct;
  return (
    <>
      <div className="tt-pop-head">
        <Avatar node={node} />
        <div>
          <b>{node.name}</b>
          <span>
            {node.place ?? "Location not set"} · <Rank node={node} />
          </span>
        </div>
      </div>
      <div className="tt-pop-body">
        <div className="tt-kpis">
          <div>
            <small>Sales</small>
            <strong>{node.all.count}</strong>
          </div>
          <div>
            <small>Revenue</small>
            <strong>{node.revenueShort}</strong>
          </div>
          <div>
            <small>Commission</small>
            <strong>{node.commission}</strong>
          </div>
        </div>
        <div className="tt-target-row">
          <span>
            This month · {node.month.count} sale{node.month.count === 1 ? "" : "s"}
          </span>
          <b>{pct === null ? "No target" : `${pct}% of ${node.target}`}</b>
        </div>
        <div className="tt-bar">
          <i style={{ width: `${pct === null ? 0 : Math.min(100, pct)}%` }} />
        </div>
        <div className="tt-sec">Latest sales</div>
        {node.salesList.length === 0 ? (
          <div className="tt-empty-line">No sales recorded yet.</div>
        ) : (
          node.salesList.slice(0, 3).map((s) => (
            <div className="tt-mini-sale" key={s.ref}>
              <div>
                <b>{s.customer}</b>
                <span>{s.item}</span>
              </div>
              <div className="r">
                <b>{s.amount}</b>
                <span>
                  <SaleStatus status={s.status} /> · {shortDate(s.date)}
                </span>
              </div>
            </div>
          ))
        )}
        {node.regions.length > 0 && (
          <>
            <div className="tt-sec">Where they sell</div>
            <div className="tt-regions">
              {node.regions.slice(0, 6).map((r) => (
                <span key={r.name}>
                  <b>{r.count}</b> {r.name}
                </span>
              ))}
            </div>
          </>
        )}
      </div>
      <div className="tt-pop-foot">
        Click for full details <Icon name="arrowRight" size={12} />
      </div>
    </>
  );
}

/** Click on a member: everything about them, with links to the pages that have more. */
function DetailsDrawer({ node, sponsor, onClose, onOpen }: { node: TreeNode; sponsor: TreeNode | null; onClose: () => void; onOpen: (n: TreeNode) => void }) {
  const [range, setRange] = useState<"month" | "all">("all");
  const list = range === "month" ? node.salesList.filter((s) => s.thisMonth) : node.salesList;
  const stats = range === "month" ? node.month : node.all;
  const team = countAll(node);
  const pct = node.monthPct;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <div className="tt-scrim" onClick={onClose} />
      <aside className="tt-drawer" role="dialog" aria-modal="true" aria-label={`${node.name}: details`}>
        <div className="tt-dr-head">
          <div className="tt-dr-top">
            <Avatar node={node} className="lg" />
            <div className="tt-dr-id">
              <h3>{node.name}</h3>
              <div className="tt-meta">
                <Rank node={node} />
                {node.place && (
                  <span>
                    <Icon name="globe" size={12} />
                    {node.place}
                  </span>
                )}
                <span>
                  <Icon name="calendar" size={12} />
                  Joined {longDate(node.joined)}
                </span>
              </div>
              <div className="tt-meta">
                <span>
                  Code <b className="mono">{node.code ?? "—"}</b>
                </span>
                <span>
                  Sponsor <b>{sponsor ? sponsor.name : "BrandGills"}</b>
                </span>
                <span>
                  Team <b>{team}</b>
                </span>
              </div>
            </div>
            <button type="button" className="icon-btn tt-x" onClick={onClose} aria-label="Close">
              <Icon name="close" size={16} />
            </button>
          </div>
          <div className="tt-dr-links">
            <Link className="btn btn-sm btn-black" href={`/admin/users/${node.id}`}>
              <Icon name="users" size={13} /> Open full profile
            </Link>
            <Link className="btn btn-sm btn-secondary" href={`/admin/sales/referrals?sales=${node.id}`}>
              <Icon name="list" size={13} /> All their sales
            </Link>
            <Link className="btn btn-sm btn-secondary" href={`/admin/sales/members/${node.id}`}>
              <Icon name="edit" size={13} /> Edit member
            </Link>
          </div>
        </div>

        <div className="tt-dr-body">
          <div className="tt-dr-kpis">
            <div>
              <small>Sales</small>
              <strong>{stats.count}</strong>
              <em>{stats.paidCount} paid</em>
            </div>
            <div>
              <small>Revenue</small>
              <strong>{stats.revenue}</strong>
              <em>{stats.paidRevenue} paid</em>
            </div>
            <div>
              <small>Commission</small>
              <strong>{node.commission}</strong>
              <em>{node.teamEarned ? `${node.teamEarned} from team` : "all time"}</em>
            </div>
            <div>
              <small>Month target</small>
              <strong>{pct === null ? "—" : `${pct}%`}</strong>
              <em>{node.target ? `of ${node.target}` : "not set"}</em>
            </div>
          </div>

          <div className="tt-dr-row">
            <h4>Sales</h4>
            <div className="tt-views" role="group" aria-label="Period">
              <button type="button" className={range === "month" ? "active" : ""} onClick={() => setRange("month")}>
                This month
              </button>
              <button type="button" className={range === "all" ? "active" : ""} onClick={() => setRange("all")}>
                All time
              </button>
            </div>
          </div>
          {list.length === 0 ? (
            <div className="tt-dr-empty">No sales {range === "month" ? "this month" : "yet"}.</div>
          ) : (
            <table className="tt-tbl">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Sold</th>
                  <th className="hide-sm">Region</th>
                  <th className="r">Amount</th>
                </tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.ref}>
                    <td>
                      <b>{s.customer}</b>
                      <span>
                        {s.customerType} · <span className="mono">{s.ref}</span>
                      </span>
                    </td>
                    <td>
                      {s.item}
                      <span>
                        {shortDate(s.date)} · <SaleStatus status={s.status} />
                      </span>
                    </td>
                    <td className="hide-sm">{s.region ?? "—"}</td>
                    <td className="r">
                      <b>{s.amount}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {node.salesList.length >= 50 && range === "all" && (
            <p className="tt-dr-note">
              Showing the latest 50.{" "}
              <Link className="link" href={`/admin/sales/referrals?sales=${node.id}`}>
                See all their sales
              </Link>
            </p>
          )}

          {node.regions.length > 0 && (
            <>
              <div className="tt-dr-row">
                <h4>Where they sell</h4>
              </div>
              <div className="tt-regions">
                {node.regions.map((r) => (
                  <span key={r.name}>
                    <b>{r.count}</b> {r.name}
                  </span>
                ))}
              </div>
            </>
          )}

          <div className="tt-dr-row">
            <h4>Their team</h4>
            <span className="text-xs text-muted">
              {team} member{team === 1 ? "" : "s"}
            </span>
          </div>
          {node.children.length === 0 ? (
            <div className="tt-empty-line">No one has joined with {node.name.split(" ")[0]}&apos;s code yet.</div>
          ) : (
            <div className="tt-team">
              {node.children.map((c) => (
                <button type="button" key={c.id} onClick={() => onOpen(c)}>
                  <Avatar node={c} />
                  <span>
                    <small>
                      {rankOf(c)}
                      {c.place ? ` · ${c.place}` : ""}
                    </small>
                    <b>{c.name}</b>
                    <em>
                      {c.sales} sale{c.sales === 1 ? "" : "s"} · {c.revenueShort}
                    </em>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

function listRows(nodes: TreeNode[], collapsed: Set<string>, depth = 0, out: { node: TreeNode; depth: number }[] = []) {
  for (const n of nodes) {
    out.push({ node: n, depth });
    if (!collapsed.has(n.id)) listRows(n.children, collapsed, depth + 1, out);
  }
  return out;
}

export function TeamTreeChart({ roots }: { roots: TreeNode[] }) {
  const levels = useMemo(() => depthOf(roots), [roots]);
  const total = useMemo(() => roots.reduce((s, r) => s + 1 + countAll(r), 0), [roots]);
  const parentOf = useMemo(() => {
    const map = new Map<string, TreeNode>();
    const walk = (list: TreeNode[]) => list.forEach((n) => n.children.forEach((c) => (map.set(c.id, n), walk([c]))));
    walk(roots);
    return map;
  }, [roots]);
  const [view, setView] = useState<"chart" | "list">("chart");
  const [expandTo, setExpandTo] = useState(0); // 0 = all levels
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [details, setDetails] = useState<TreeNode | null>(null);
  const [hover, setHover] = useState<{ node: TreeNode; x: number; y: number } | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ----- zoom & pan -----
  const vpRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [cam, setCam] = useState({ s: 1, x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [full, setFull] = useState(false);

  const fit = useCallback((widthOnly: boolean) => {
    const vp = vpRef.current;
    const stage = stageRef.current;
    if (!vp || !stage) return;
    const w = stage.offsetWidth;
    const h = stage.offsetHeight;
    const s = Math.min(1, vp.clientWidth / w, widthOnly ? 1 : vp.clientHeight / h);
    setCam({ s, x: (vp.clientWidth - w * s) / 2, y: Math.max(0, (vp.clientHeight - h * s) / 2) });
  }, []);
  const zoomAt = useCallback((f: number, cx?: number, cy?: number) =>
    setCam((c) => {
      const vp = vpRef.current;
      const px = cx ?? (vp ? vp.clientWidth / 2 : 0);
      const py = cy ?? (vp ? vp.clientHeight / 2 : 0);
      const s = Math.min(2, Math.max(0.3, c.s * f));
      return { s, x: px - ((px - c.x) * s) / c.s, y: py - ((py - c.y) * s) / c.s };
    }), []);

  useLayoutEffect(() => {
    if (view !== "chart") return;
    const id = requestAnimationFrame(() => fit(true));
    return () => cancelAnimationFrame(id);
  }, [view, fit, expandTo]);
  useEffect(() => {
    const onResize = () => fit(true);
    const onFs = () => {
      setFull(!!document.fullscreenElement);
      setTimeout(() => fit(false), 60);
    };
    window.addEventListener("resize", onResize);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("resize", onResize);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [fit]);
  // Ctrl / ⌘ + wheel zooms the chart (a plain wheel still scrolls the page).
  useEffect(() => {
    const vp = vpRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = vp.getBoundingClientRect();
      const z = uiZoom();
      zoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, (e.clientX - r.left) / z, (e.clientY - r.top) / z);
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [view, zoomAt]);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a, .tt-zoom")) return;
    const z = uiZoom();
    dragRef.current = { x: e.clientX / z - cam.x, y: e.clientY / z - cam.y };
    setDragging(true);
    setHover(null);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const z = uiZoom();
    setCam((c) => ({ ...c, x: e.clientX / z - d.x, y: e.clientY / z - d.y }));
  };
  const onPointerUp = () => {
    dragRef.current = null;
    setDragging(false);
  };

  // ----- open / close branches -----
  const applyLevel = (n: number) => {
    setExpandTo(n);
    const next = new Set<string>();
    if (n > 0) {
      const walk = (list: TreeNode[], depth: number) => {
        for (const node of list) {
          if (depth + 1 >= n && node.children.length) next.add(node.id);
          walk(node.children, depth + 1);
        }
      };
      walk(roots, 0);
    }
    setCollapsed(next);
  };
  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // ----- hover summary -----
  const hoverSales = (node: TreeNode, el: HTMLElement | null) => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (!el) {
      hideTimer.current = setTimeout(() => setHover(null), 180);
      return;
    }
    if (dragRef.current) return;
    // Screen px → CSS px (the page may be zoomed out, see lib/ui-zoom.ts).
    const z = uiZoom();
    const b = el.getBoundingClientRect();
    const r = { top: b.top / z, left: b.left / z, right: b.right / z };
    const w = 330;
    let x = r.right + 10;
    if (x + w > window.innerWidth / z - 8) x = r.left - w - 10;
    const y = Math.min(Math.max(8, r.top - 40), window.innerHeight / z - 420);
    setHover({ node, x: Math.max(8, x), y: Math.max(8, y) });
  };
  const openDetails = (n: TreeNode) => {
    setHover(null);
    setDetails(n);
  };

  return (
    <div className={`tt${full ? " tt-full" : ""}`} ref={cardRef}>
      <div className="tt-bar">
        <span className="tt-count">
          {total} member{total === 1 ? "" : "s"} · {levels} level{levels === 1 ? "" : "s"}
        </span>
        <div className="tt-controls">
          <label className="tt-expand">
            <span>Expand to</span>
            <select value={expandTo} onChange={(e) => applyLevel(Number(e.target.value))} aria-label="Expand the tree to a level">
              <option value={0}>All levels</option>
              {Array.from({ length: levels }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  Level {n}
                </option>
              ))}
            </select>
          </label>
          <div className="tt-views" role="group" aria-label="View">
            <button type="button" className={view === "chart" ? "active" : ""} onClick={() => setView("chart")} aria-pressed={view === "chart"}>
              <Icon name="sales" size={14} /> Chart
            </button>
            <button type="button" className={view === "list" ? "active" : ""} onClick={() => setView("list")} aria-pressed={view === "list"}>
              <Icon name="list" size={14} /> List
            </button>
          </div>
          <Link href="/admin/sales/new" className="btn btn-gold btn-sm">
            <Icon name="plus" size={14} /> Add member
          </Link>
        </div>
      </div>

      <div className="tt-legend">
        <div>
          <span className="tt-legend-lbl">Ring</span>
          <span>
            <i className="tt-ring-demo" />
            This month&apos;s target
          </span>
          <span>
            <i className="tt-ok-demo">
              <Icon name="check" size={9} />
            </i>
            Target reached
          </span>
        </div>
        <span className="tt-legend-sep" />
        <div>
          <span className="tt-legend-lbl">Rank</span>
          <span>
            <i className="tt-rk director">Director</i> 6+ team
          </span>
          <span>
            <i className="tt-rk manager">Manager</i> 3–5
          </span>
          <span>
            <i className="tt-rk partner">Partner</i> 1–2
          </span>
          <span>
            <i className="tt-rk associate">Associate</i>
          </span>
        </div>
        <span className="tt-legend-hint">Hover a member&apos;s sales for a summary · click for details</span>
      </div>

      {view === "chart" ? (
        <div
          className={`tt-viewport${dragging ? " grabbing" : ""}`}
          ref={vpRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="tt-stage" ref={stageRef} style={{ transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.s})` }}>
            <div className="tt-tree">
              <ul>
                <li>
                  <div className="tt-root">
                    <div className="tt-root-logo">
                      <span>
                        B<i>G</i>
                      </span>
                    </div>
                    <b>BrandGills</b>
                    <small>Sales network · {total} members</small>
                  </div>
                  <ul>
                    {roots.map((r) => (
                      <Branch key={r.id} node={r} depth={0} collapsed={collapsed} toggle={toggle} openDetails={openDetails} hoverSales={hoverSales} />
                    ))}
                  </ul>
                </li>
              </ul>
            </div>
          </div>
          <span className="tt-hint">Drag to move · Ctrl + scroll to zoom</span>
          <div className="tt-zoom">
            <button type="button" onClick={() => zoomAt(1 / 1.2)} aria-label="Zoom out">
              <Icon name="zoomOut" size={15} />
            </button>
            <span>{Math.round(cam.s * 100)}%</span>
            <button type="button" onClick={() => zoomAt(1.2)} aria-label="Zoom in">
              <Icon name="zoomIn" size={15} />
            </button>
            <i />
            <button type="button" className="fit" onClick={() => fit(false)}>
              Fit
            </button>
            <button
              type="button"
              onClick={() => (document.fullscreenElement ? document.exitFullscreen() : cardRef.current?.requestFullscreen?.())}
              aria-label={full ? "Exit full screen" : "Full screen"}
            >
              <Icon name={full ? "close" : "grid"} size={15} />
            </button>
          </div>
        </div>
      ) : (
        <div className="tt-list">
          <table className="dtable">
            <thead>
              <tr>
                <th>Member</th>
                <th>Rank</th>
                <th>Level</th>
                <th>Referral code</th>
                <th className="col-right">Team</th>
                <th className="col-right">Sales</th>
                <th className="col-right">Revenue</th>
                <th className="col-right">Target</th>
              </tr>
            </thead>
            <tbody>
              {listRows(roots, collapsed).map(({ node, depth }) => (
                <tr key={node.id}>
                  <td>
                    <div className="tt-row" style={{ paddingLeft: depth * 20 }}>
                      {node.children.length ? (
                        <button type="button" className="tt-row-toggle" onClick={() => toggle(node.id)} aria-label={collapsed.has(node.id) ? "Show team" : "Hide team"}>
                          <Icon name={collapsed.has(node.id) ? "plus" : "minus"} size={11} />
                        </button>
                      ) : (
                        <span className="tt-row-toggle blank" />
                      )}
                      <Avatar node={node} className="sm" />
                      <span className="tt-row-name">
                        <button type="button" onClick={() => openDetails(node)}>
                          {node.name}
                        </button>
                        {node.place && <small>{node.place}</small>}
                      </span>
                    </div>
                  </td>
                  <td>
                    <Rank node={node} />
                  </td>
                  <td>Level {depth + 1}</td>
                  <td>
                    <span className="mono">{node.code ?? "—"}</span>
                  </td>
                  <td className="col-right">{countAll(node)}</td>
                  <td className="col-right">
                    <button type="button" className="link" onClick={() => openDetails(node)}>
                      {node.sales}
                    </button>
                  </td>
                  <td className="col-right">{node.all.revenue}</td>
                  <td className="col-right">{node.monthPct === null ? "—" : `${node.monthPct}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {hover && (
        <div
          className="tt-pop"
          style={{ left: hover.x, top: hover.y }}
          onMouseEnter={() => hideTimer.current && clearTimeout(hideTimer.current)}
          onMouseLeave={() => setHover(null)}
          onClick={() => openDetails(hover.node)}
        >
          <SalesSummary node={hover.node} />
        </div>
      )}
      {details && <DetailsDrawer key={details.id} node={details} sponsor={parentOf.get(details.id) ?? null} onClose={() => setDetails(null)} onOpen={openDetails} />}
    </div>
  );
}
