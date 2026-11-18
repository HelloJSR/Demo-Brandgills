"use client";

import { useMemo, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { currencyForCountry } from "@/lib/currency";
import { resendAgentLogin } from "@/app/sales/team/actions";
import { MonthBars, Ring, Sparkline } from "./charts";
import { AddAgentSheet, type SponsorOption } from "./AddAgentSheet";
import { initials, type TeamAgent, type TeamSponsor, type TeamViewer } from "./team-types";

// Sales → My Team: hero, KPIs with trends, the team as an org chart (target
// rings, levels, collapse, zoom) or a list, leaderboard, activity, a member
// drawer (overview / team / sales) and "Add sales agent" on every node.

const levelOf = (d: number) => Math.min(d, 3);
const SALE_LABEL: Record<string, string> = { pending: "Pending", approved: "Approved", paid: "Paid", rejected: "Rejected", cancelled: "Cancelled" };
const SALE_TONE: Record<string, string> = { pending: "pending", approved: "confirmed", paid: "confirmed", rejected: "cancelled", cancelled: "cancelled" };

export function SalesTeamBoard({
  viewer,
  sponsor = null,
  agents,
  overridePcts,
  standardPct,
  months,
  monthKeys,
  openAdd,
}: {
  viewer: TeamViewer;
  /** Who the viewer reports to (null at the top of the tree). */
  sponsor?: TeamSponsor | null;
  agents: TeamAgent[];
  overridePcts: number[];
  standardPct: number;
  /** Last 6 month labels, oldest first (matches each agent's history). */
  months: string[];
  /** Same months as YYYY-MM. */
  monthKeys: string[];
  openAdd: boolean;
}) {
  const router = useRouter();
  const [view, setView] = useState<"chart" | "list">("chart");
  const [selected, setSelected] = useState<string | null>(null);
  const [showSponsor, setShowSponsor] = useState(false);
  const [tab, setTab] = useState<"overview" | "team" | "sales">("overview");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [zoom, setZoom] = useState(0.9);
  const [adding, setAdding] = useState<string | null>(openAdd ? viewer.id : null);
  const [toast, setToast] = useState<string | null>(null);
  const [resent, setResent] = useState<{ id: string; otp?: string; error?: string } | null>(null);
  const [resending, startResend] = useTransition();
  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3800);
  };

  // Whole amounts in the viewer's currency (stored in INR) — cents only add noise on the chart.
  const cur = currencyForCountry(viewer.country);
  const money = (n: number) => `${cur.symbol}${Math.round(n * cur.perInr).toLocaleString(cur.locale)}`;
  const short = (n: number) => {
    const v = n * cur.perInr;
    return v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}K` : String(Math.round(v));
  };

  const byId = useMemo(() => new Map(agents.map((m) => [m.id, m])), [agents]);
  const kids = (id: string) => agents.filter((m) => m.sponsorId === id);
  const downline = (id: string): TeamAgent[] => kids(id).flatMap((k) => [k, ...downline(k.id)]);
  const pathTo = (id: string): TeamAgent[] => {
    const out: TeamAgent[] = [];
    let at = byId.get(id);
    while (at && out.length < 50) {
      out.unshift(at);
      at = byId.get(at.sponsorId);
    }
    return out;
  };
  const sponsorName = (m: TeamAgent) => (m.sponsorId === viewer.id ? "You" : (byId.get(m.sponsorId)?.name ?? "—"));
  const overridePctFor = (m: TeamAgent) => (m.depth <= overridePcts.length ? overridePcts[m.depth - 1] : null);

  // KPIs
  const teamHistory = months.map((_, i) => agents.reduce((n, m) => n + (m.history[i] ?? 0), 0));
  const teamMonth = teamHistory[teamHistory.length - 1] ?? 0;
  const lastMonth = teamHistory[teamHistory.length - 2] ?? 0;
  const growth = lastMonth > 0 ? Math.round(((teamMonth - lastMonth) / lastMonth) * 100) : null;
  const teamTotal = agents.reduce((n, m) => n + m.total, 0);
  const overridesAll = agents.reduce((n, m) => n + m.earnedFrom, 0);
  const overridesHistory = months.map((_, i) => agents.reduce((n, m) => n + ((m.history[i] ?? 0) * (overridePctFor(m) ?? 0)) / 100, 0));
  const active = agents.filter((m) => m.status === "active").length;
  const sizeHistory = monthKeys.map((k) => agents.filter((m) => m.joined.slice(0, 7) <= k).length);
  const levels = Math.max(0, ...agents.map((m) => m.depth));
  const leaders = [...agents]
    .filter((m) => m.status === "active" && m.month > 0)
    .sort((a, b) => b.month - a.month)
    .slice(0, 5);
  const activity = (() => {
    const ev: { key: string; when: string; label: string; text: string; icon: "coin" | "users" | "mail"; who: TeamAgent }[] = [];
    for (const m of agents) {
      const s = m.sales[0];
      if (s) ev.push({ key: `${m.id}-s`, when: s.date, label: s.dateLabel, text: `sold ${s.item}${s.customer ? ` to ${s.customer}` : ""} · ${cur.symbol}${Math.round(s.amount * cur.perInr).toLocaleString(cur.locale)}`, icon: "coin", who: m });
      ev.push({ key: `${m.id}-j`, when: m.joined, label: m.joinedLabel, text: m.status === "invited" ? "was added — awaiting first login" : "joined the team", icon: m.status === "invited" ? "mail" : "users", who: m });
    }
    return ev.sort((a, b) => (a.when < b.when ? 1 : -1)).slice(0, 7);
  })();

  const q = query.trim().toLowerCase();
  const matches = (m: TeamAgent) => !q || m.name.toLowerCase().includes(q) || (m.code ?? "").toLowerCase().includes(q);
  const toggle = (id: string) =>
    setCollapsed((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const open = (id: string) => {
    setSelected(id);
    setTab("overview");
  };

  // Anyone active in the viewer's tree can take a new agent.
  const sponsors: SponsorOption[] = [{ id: viewer.id, name: viewer.name, level: 0 }, ...agents.filter((m) => m.status === "active").map((m) => ({ id: m.id, name: m.name, level: m.depth }))];
  const startAdd = (id: string) => {
    const target = byId.get(id);
    if (target && target.status !== "active") {
      flash(`${target.name} needs to be active before agents can be added under them.`);
      return;
    }
    setAdding(id);
  };
  const closeAdd = () => {
    setAdding(null);
    if (openAdd) router.replace("/sales/team", { scroll: false });
  };

  const copyLink = async () => {
    if (!viewer.link) return;
    try {
      await navigator.clipboard.writeText(viewer.link);
      flash("Referral link copied.");
    } catch {
      flash(viewer.link);
    }
  };
  const resend = (m: TeamAgent) =>
    startResend(async () => {
      const r = await resendAgentLogin(m.id);
      if (!r || !r.ok) {
        setResent({ id: m.id, error: r?.error ?? "Couldn't send a new login." });
        return;
      }
      setResent({ id: m.id, otp: r.otp });
      if (r.emailed) flash(`New login details sent to ${r.email}.`);
      router.refresh();
    });

  const sel = selected ? (byId.get(selected) ?? null) : null;
  const selPct = sel?.target ? Math.round((sel.month / sel.target) * 100) : null;
  const avatar = (m: TeamAgent, size = "") => (
    <span className={`stx-av${size ? ` ${size}` : ""} lvl-${levelOf(m.depth)}${m.photo ? " has-photo" : ""}`} style={m.photo ? { backgroundImage: `url('${m.photo}')` } : undefined}>
      {!m.photo && initials(m.name)}
    </span>
  );

  // The viewer's own card with their team below it.
  const meTree = (
    <>
              <div className="stx-node is-me">
                <Ring pct={null} size={48}>
                  <span className="stx-av lvl-0">{initials(viewer.name) || "Y"}</span>
                </Ring>
                <div className="stx-node-txt">
                  <b>You</b>
                  <small>{viewer.code ?? "Code pending"}</small>
                  <small className="stx-node-val">{money(teamMonth)} team · this month</small>
                </div>
                <button type="button" className="stx-node-add" title="Add an agent under you" aria-label="Add an agent under you" onClick={() => setAdding(viewer.id)}>
                  <Icon name="plus" size={12} />
                </button>
              </div>
              <Branch parent={viewer.id} kids={kids} collapsed={collapsed} toggle={toggle} selected={selected} onSelect={open} onAdd={startAdd} matches={matches} downline={downline} money={money} avatar={avatar} />
    </>
  );

  return (
    <div className="stx">
      {/* Hero */}
      <section className="stx-hero">
        <span className="stx-hero-glow" aria-hidden />
        <div className="stx-hero-who">
          <span className="stx-av xl lvl-0">{initials(viewer.name) || <Icon name="creators" size={22} />}</span>
          <div>
            <span className="stx-eyebrow">
              <Icon name="star" size={12} /> My team
            </span>
            <h1>Your sales team</h1>
            <p>
              {agents.length} agent{agents.length === 1 ? "" : "s"}
              {agents.length ? ` across ${levels} level${levels === 1 ? "" : "s"} · ${active} active` : ""} · referral code <b>{viewer.code ?? "pending"}</b>
            </p>
          </div>
        </div>
        <div className="stx-hero-actions">
          <button type="button" className="btn btn-secondary" onClick={copyLink} disabled={!viewer.link}>
            <Icon name="link" size={14} /> Share referral link
          </button>
          <button type="button" className="btn btn-gold" onClick={() => setAdding(viewer.id)}>
            <Icon name="plus" size={15} /> Add sales agent
          </button>
        </div>
      </section>

      {/* KPIs */}
      <section className="stx-kpis">
        <div className="stx-kpi">
          <div className="stx-kpi-top">
            <span className="stx-kpi-ic">
              <Icon name="users" size={15} />
            </span>
            <small>Team members</small>
          </div>
          <b>{agents.length}</b>
          <div className="stx-kpi-foot">
            <em>
              {kids(viewer.id).length} direct · {agents.length - kids(viewer.id).length} below
            </em>
            <Sparkline values={sizeHistory} />
          </div>
        </div>
        <div className="stx-kpi">
          <div className="stx-kpi-top">
            <span className="stx-kpi-ic">
              <Icon name="calendar" size={15} />
            </span>
            <small>Team sales · this month</small>
          </div>
          <b>{money(teamMonth)}</b>
          <div className="stx-kpi-foot">
            {growth === null ? (
              <em>No sales last month</em>
            ) : (
              <em className={growth >= 0 ? "up" : "down"}>
                <Icon name={growth >= 0 ? "trendUp" : "trendDown"} size={12} /> {growth >= 0 ? "+" : ""}
                {growth}% vs last month
              </em>
            )}
            <Sparkline values={teamHistory} />
          </div>
        </div>
        <div className="stx-kpi">
          <div className="stx-kpi-top">
            <span className="stx-kpi-ic">
              <Icon name="trendUp" size={15} />
            </span>
            <small>Team sales · all time</small>
          </div>
          <b>{money(teamTotal)}</b>
          <div className="stx-kpi-foot">
            <em>{agents.reduce((n, m) => n + m.sales.length, 0)} sales</em>
            <Sparkline values={teamHistory.map((_, i) => teamHistory.slice(0, i + 1).reduce((a, b) => a + b, 0))} />
          </div>
        </div>
        <div className="stx-kpi is-gold">
          <div className="stx-kpi-top">
            <span className="stx-kpi-ic">
              <Icon name="coin" size={15} />
            </span>
            <small>Your Team Sales</small>
          </div>
          <b>{money(overridesAll)}</b>
          <div className="stx-kpi-foot">
            <em>{overridePcts.length ? overridePcts.map((p, i) => `L${i + 1} ${p}%`).join(" · ") : "No Team Sales levels set"}</em>
            <Sparkline values={overridesHistory} />
          </div>
        </div>
      </section>

      {/* Commission strip */}
      <section className="stx-rates">
        <div className="stx-rate">
          <small>Your rate</small>
          <b>{viewer.commissionPct}%</b>
        </div>
        {overridePcts.map((p, i) => (
          <div className="stx-rate" key={`L${i + 1}`}>
            <small>L{i + 1} Team Sales</small>
            <b>{p}%</b>
          </div>
        ))}
        <div className="stx-rate">
          <small>New agents</small>
          <b>{standardPct}%</b>
        </div>
        <p>
          <Icon name="lock" size={13} /> Rates are set by BrandGills. Adding agents never changes yours.
        </p>
      </section>

      <div className="stx-grid">
        {/* Team */}
        <section className="stx-card stx-team">
          <div className="stx-toolbar">
            <div className="stx-seg" role="tablist" aria-label="Team view">
              <button type="button" role="tab" aria-selected={view === "chart"} className={view === "chart" ? "active" : ""} onClick={() => setView("chart")}>
                <Icon name="grid" size={13} /> Hierarchy
              </button>
              <button type="button" role="tab" aria-selected={view === "list"} className={view === "list" ? "active" : ""} onClick={() => setView("list")}>
                <Icon name="list" size={13} /> List
              </button>
            </div>
            <label className="stx-search">
              <Icon name="search" size={14} />
              <input type="search" placeholder="Find an agent or code" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Find an agent or code" />
            </label>
            {view === "chart" && (
              <div className="stx-tools">
                <button type="button" title="Collapse all" aria-label="Collapse all" onClick={() => setCollapsed(new Set(agents.filter((m) => kids(m.id).length).map((m) => m.id)))}>
                  <Icon name="chevronUp" size={14} />
                </button>
                <button type="button" title="Expand all" aria-label="Expand all" onClick={() => setCollapsed(new Set())}>
                  <Icon name="chevronDown" size={14} />
                </button>
                <span />
                <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(1)))}>
                  <Icon name="zoomOut" size={14} />
                </button>
                <b>{Math.round(zoom * 100)}%</b>
                <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(1.3, +(z + 0.1).toFixed(1)))}>
                  <Icon name="zoomIn" size={14} />
                </button>
              </div>
            )}
          </div>

          {view === "chart" ? (
            <>
              <div className="stx-chart">
                <div className="stx-chart-inner" style={{ zoom }}>
                  <ul className="stx-tree">
                    <li>
                      {sponsor ? (
                        <>
                          <button type="button" className="stx-node is-sponsor" onClick={() => setShowSponsor(true)} aria-label={`${sponsor.name}: contact details`}>
                            <span className="stx-av lvl-0">{initials(sponsor.name) || "S"}</span>
                            <span className="stx-node-txt">
                              <b>{sponsor.name}</b>
                              <small>Your sponsor</small>
                              <small className="stx-node-val">Tap for contact details</small>
                            </span>
                          </button>
                          <ul>
                            <li>{meTree}</li>
                          </ul>
                        </>
                      ) : (
                        meTree
                      )}
                    </li>
                  </ul>
                  {agents.length === 0 && (
                    <p className="stx-muted" style={{ marginTop: 18, textAlign: "center" }}>
                      No one in your team yet — add your first agent with the + on your card.
                    </p>
                  )}
                </div>
              </div>
              <div className="stx-legend">
                {overridePcts.map((p, i) => (
                  <span key={`lg${i + 1}`}>
                    <i className={`lvl-${Math.min(i + 1, 3)}`} /> L{i + 1} · earns you {p}%
                  </span>
                ))}
                <span>
                  <i className="lvl-3" /> L{overridePcts.length + 1}+
                </span>
                <span>
                  <i className="ring" /> Ring = monthly target
                </span>
              </div>
            </>
          ) : (
            <div className="stx-table-wrap">
              <table className="stx-table">
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th>Level</th>
                    <th>Reports to</th>
                    <th>Team</th>
                    <th>Trend</th>
                    <th className="n">This month</th>
                    <th className="n">All time</th>
                  </tr>
                </thead>
                <tbody>
                  {agents.filter(matches).map((m) => (
                    <tr key={m.id} className={selected === m.id ? "is-sel" : ""} onClick={() => open(m.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && open(m.id)}>
                      <td>
                        <span className="stx-cell-who">
                          {avatar(m, "sm")}
                          <span>
                            <b>{m.name}</b>
                            <small>{m.code ?? "—"}</small>
                          </span>
                          {m.status !== "active" && <i className={`stx-pill is-${m.status}`}>{m.status === "invited" ? "Awaiting login" : "Inactive"}</i>}
                        </span>
                      </td>
                      <td>
                        <i className={`stx-lvl lvl-${levelOf(m.depth)}`}>L{m.depth}</i>
                      </td>
                      <td>{sponsorName(m)}</td>
                      <td>{downline(m.id).length || "—"}</td>
                      <td>
                        <Sparkline values={m.history} width={80} height={24} />
                      </td>
                      <td className="n">{money(m.month)}</td>
                      <td className="n">{money(m.total)}</td>
                    </tr>
                  ))}
                  {agents.filter(matches).length === 0 && (
                    <tr>
                      <td colSpan={7} className="stx-muted" style={{ textAlign: "center", padding: 24 }}>
                        {agents.length ? "No agent matches that search." : "No one in your team yet."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Side: leaderboard + activity */}
        <aside className="stx-side">
          <section className="stx-card">
            <h3 className="stx-card-title">
              <Icon name="star" size={14} /> Top performers · {months[months.length - 1]}
            </h3>
            {leaders.length === 0 ? (
              <p className="stx-muted">No team sales this month yet.</p>
            ) : (
              <ol className="stx-leaders">
                {leaders.map((m, i) => (
                  <li key={m.id}>
                    <button type="button" onClick={() => open(m.id)}>
                      <span className={`stx-medal m-${i + 1}`}>{i + 1}</span>
                      {avatar(m, "sm")}
                      <span className="stx-leader-txt">
                        <b>{m.name}</b>
                        <span className="stx-leader-bar">
                          <i style={{ width: `${(m.month / Math.max(1, leaders[0].month)) * 100}%` }} />
                        </span>
                      </span>
                      <em>{short(m.month)}</em>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>
          <section className="stx-card">
            <h3 className="stx-card-title">
              <Icon name="bell" size={14} /> Team activity
            </h3>
            {activity.length === 0 ? (
              <p className="stx-muted">Activity from your team shows up here.</p>
            ) : (
              <ul className="stx-feed">
                {activity.map((a) => (
                  <li key={a.key}>
                    <span className={`stx-feed-ic ${a.icon}`}>
                      <Icon name={a.icon} size={12} />
                    </span>
                    <span>
                      <button type="button" onClick={() => open(a.who.id)}>
                        {a.who.name}
                      </button>{" "}
                      {a.text}
                      <small>{a.label}</small>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      {/* Member drawer */}
      {sel && (
        <div className="stx-drawer-wrap" onClick={() => setSelected(null)}>
          <aside className="stx-drawer" onClick={(e) => e.stopPropagation()} aria-label={`${sel.name} details`}>
            <div className="stx-drawer-head">
              <button type="button" className="icon-btn stx-drawer-x" aria-label="Close" onClick={() => setSelected(null)}>
                <Icon name="close" size={15} />
              </button>
              <Ring pct={selPct} size={64} stroke={4}>
                {avatar(sel, "lg")}
              </Ring>
              <div>
                <b>{sel.name}</b>
                <small>
                  {sel.code ?? "No code yet"} · joined {sel.joinedLabel}
                </small>
                <nav className="stx-crumbs" aria-label="Reporting line">
                  <button type="button" onClick={() => setSelected(null)}>
                    You
                  </button>
                  {pathTo(sel.id).map((p) => (
                    <span key={p.id}>
                      <Icon name="chevronRight" size={11} />
                      <button type="button" onClick={() => open(p.id)} className={p.id === sel.id ? "is-now" : ""}>
                        {p.name}
                      </button>
                    </span>
                  ))}
                </nav>
              </div>
            </div>

            {sel.status === "invited" && (
              <div className="stx-await">
                <Icon name="mail" size={15} />
                <span>
                  <b>Awaiting first login</b>
                  <small>
                    {sel.loginSentLabel ? `Login details and a one-time password went to ${sel.email ?? "their e-mail"} on ${sel.loginSentLabel}.` : `They haven't signed in yet${sel.email ? ` (${sel.email})` : ""}.`} They must set their own password when they do.
                  </small>
                  {resent?.id === sel.id && resent.error && <small style={{ color: "var(--color-danger)" }}>{resent.error}</small>}
                  {resent?.id === sel.id && resent.otp && (
                    <small>
                      The e-mail couldn&apos;t be sent — share this one-time password yourself: <b style={{ letterSpacing: "0.05em" }}>{resent.otp}</b>
                    </small>
                  )}
                </span>
                <div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => resend(sel)} disabled={resending}>
                    <Icon name="refresh" size={13} /> {resending ? "Sending…" : "Resend login"}
                  </button>
                </div>
              </div>
            )}

            <div className="stx-tabs" role="tablist">
              {(["overview", "team", "sales"] as const).map((t) => (
                <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>
                  {t === "overview" ? "Overview" : t === "team" ? `Team · ${downline(sel.id).length}` : `Sales · ${sel.sales.length}`}
                </button>
              ))}
            </div>

            {tab === "overview" && (
              <div className="stx-drawer-body">
                <div className="stx-mini-kpis">
                  <div>
                    <small>This month</small>
                    <b>{money(sel.month)}</b>
                  </div>
                  <div>
                    <small>All time</small>
                    <b>{money(sel.total)}</b>
                  </div>
                  <div>
                    <small>Earned you</small>
                    <b>{money(sel.earnedFrom)}</b>
                  </div>
                </div>
                {sel.target ? (
                  <div className="stx-target">
                    <div>
                      <span>Monthly target</span>
                      <b>
                        {money(sel.month)} / {money(sel.target)}
                      </b>
                    </div>
                    <i>
                      <i style={{ width: `${Math.min(100, selPct ?? 0)}%` }} />
                    </i>
                    <small>{selPct}% reached</small>
                  </div>
                ) : (
                  <p className="stx-muted">No monthly target set.</p>
                )}
                <div className="stx-chart-box">
                  <span>Last 6 months</span>
                  <MonthBars values={sel.history.map((v) => Math.round(v * cur.perInr))} labels={months} />
                </div>
                <dl className="stx-facts">
                  <dt>Level</dt>
                  <dd>
                    L{sel.depth} {overridePctFor(sel) !== null && <em className="stx-earn">earns you {overridePctFor(sel)}%</em>}
                  </dd>
                  <dt>Reports to</dt>
                  <dd>{sponsorName(sel)}</dd>
                  <dt>E-mail</dt>
                  <dd>{sel.email ?? "—"}</dd>
                  <dt>Mobile</dt>
                  <dd>{sel.phone ?? "—"}</dd>
                  {(sel.city || sel.territory) && (
                    <>
                      <dt>Area</dt>
                      <dd>{[sel.territory, sel.city].filter(Boolean).join(" · ")}</dd>
                    </>
                  )}
                  {sel.engagement && (
                    <>
                      <dt>Engagement</dt>
                      <dd>{sel.engagement}</dd>
                    </>
                  )}
                  <dt>Commission</dt>
                  <dd>
                    {sel.commissionPct}%{sel.commissionPct === standardPct ? " standard" : ""}
                  </dd>
                </dl>
              </div>
            )}

            {tab === "team" && (
              <div className="stx-drawer-body">
                {kids(sel.id).length === 0 ? (
                  <p className="stx-muted">No agents under {sel.name.split(" ")[0]} yet.</p>
                ) : (
                  <ul className="stx-mini">
                    {kids(sel.id).map((k) => (
                      <li key={k.id}>
                        <button type="button" onClick={() => open(k.id)}>
                          {avatar(k, "sm")}
                          <span>
                            <b>{k.name}</b>
                            <small>
                              {money(k.month)} this month · {downline(k.id).length} below
                            </small>
                          </span>
                          <Sparkline values={k.history} width={64} height={22} />
                          <Icon name="chevronRight" size={13} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {tab === "sales" && (
              <div className="stx-drawer-body">
                {sel.sales.length === 0 ? (
                  <p className="stx-muted">No sales yet.</p>
                ) : (
                  <ul className="stx-sales">
                    {sel.sales.map((s) => (
                      <li key={s.id}>
                        <span className="stx-sale-ic">
                          <Icon name="coin" size={13} />
                        </span>
                        <span>
                          <b>{s.customer || s.item}</b>
                          <small>
                            {s.customer ? `${s.item} · ` : ""}
                            {s.dateLabel}
                          </small>
                        </span>
                        <span className="stx-sale-amt">
                          <b>{money(s.amount)}</b>
                          <i className={`stx-pill is-${SALE_TONE[s.status] ?? "pending"}`}>{SALE_LABEL[s.status] ?? s.status}</i>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="stx-drawer-foot">
              {sel.email && (
                <a className="btn btn-secondary btn-sm" href={`mailto:${sel.email}`}>
                  <Icon name="mail" size={13} /> E-mail
                </a>
              )}
              {sel.status === "active" && (
                <button type="button" className="btn btn-gold btn-sm" onClick={() => setAdding(sel.id)}>
                  <Icon name="plus" size={13} /> Add agent under {sel.name.split(" ")[0]}
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {adding !== null && (
        <AddAgentSheet
          startSponsor={adding}
          sponsors={sponsors}
          viewerPct={viewer.commissionPct}
          standardPct={standardPct}
          overridePcts={overridePcts}
          defaultCountry={viewer.country ?? "AE"}
          onClose={closeAdd}
        />
      )}

      {showSponsor && sponsor && (
        <div className="stx-drawer-wrap" onClick={() => setShowSponsor(false)}>
          {/* Same sliding panel as a team member's details; only who they are and how to reach them. */}
          <aside className="stx-drawer" role="dialog" aria-modal="true" aria-label={`${sponsor.name} details`} onClick={(e) => e.stopPropagation()}>
            <div className="stx-drawer-head">
              <button type="button" className="icon-btn stx-drawer-x" aria-label="Close" onClick={() => setShowSponsor(false)}>
                <Icon name="close" size={15} />
              </button>
              <Ring pct={null} size={64} stroke={4}>
                <span className={`stx-av lg lvl-0${sponsor.photo ? " has-photo" : ""}`} style={sponsor.photo ? { backgroundImage: `url('${sponsor.photo}')` } : undefined}>
                  {!sponsor.photo && (initials(sponsor.name) || "S")}
                </span>
              </Ring>
              <div>
                <b>{sponsor.name}</b>
                <small>
                  Your sponsor{sponsor.code ? ` · ${sponsor.code}` : ""}
                  {sponsor.joinedLabel ? ` · joined ${sponsor.joinedLabel}` : ""}
                </small>
                <nav className="stx-crumbs" aria-label="Reporting line">
                  <span>
                    <button type="button" className="is-now" onClick={() => setShowSponsor(false)}>
                      {sponsor.name}
                    </button>
                  </span>
                  <span>
                    <Icon name="chevronRight" size={11} />
                    <button type="button" onClick={() => setShowSponsor(false)}>
                      You
                    </button>
                  </span>
                </nav>
              </div>
            </div>

            <div className="stx-drawer-body">
              <dl className="stx-facts">
                <dt>Role</dt>
                <dd>BBC - BrandGills Business Consultant</dd>
                <dt>Referral code</dt>
                <dd>{sponsor.code ?? "—"}</dd>
                <dt>E-mail</dt>
                <dd>{sponsor.email ? <a href={`mailto:${sponsor.email}`}>{sponsor.email}</a> : "—"}</dd>
                <dt>Contact number</dt>
                <dd>{sponsor.phone ? <a href={`tel:${sponsor.phone.replace(/[^\d+]/g, "")}`}>{sponsor.phone}</a> : "—"}</dd>
                <dt>Location</dt>
                <dd>{sponsor.location ?? "—"}</dd>
                {sponsor.territory && (
                  <>
                    <dt>Area</dt>
                    <dd>{sponsor.territory}</dd>
                  </>
                )}
                {sponsor.engagement && (
                  <>
                    <dt>Engagement</dt>
                    <dd>{sponsor.engagement}</dd>
                  </>
                )}
                <dt>Joined</dt>
                <dd>{sponsor.joinedLabel ?? "—"}</dd>
              </dl>
              <p className="stx-muted">Your sponsor is the person you report to. Reach out to them for help with leads, sales or your targets.</p>
            </div>

            <div className="stx-drawer-foot">
              {sponsor.email && (
                <a className="btn btn-secondary btn-sm" href={`mailto:${sponsor.email}`}>
                  <Icon name="mail" size={13} /> E-mail
                </a>
              )}
              {sponsor.phone && (
                <a className="btn btn-secondary btn-sm" href={`tel:${sponsor.phone.replace(/[^\d+]/g, "")}`}>
                  <Icon name="phone" size={13} /> Call
                </a>
              )}
              {sponsor.phone && (
                <a className="btn btn-gold btn-sm" href={`https://wa.me/${sponsor.phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">
                  <Icon name="chat" size={13} /> WhatsApp
                </a>
              )}
            </div>
          </aside>
        </div>
      )}

      {toast && (
        <div className="stx-toast" role="status">
          <Icon name="check" size={14} /> {toast}
        </div>
      )}
    </div>
  );
}

function Branch({
  parent,
  kids,
  collapsed,
  toggle,
  selected,
  onSelect,
  onAdd,
  matches,
  downline,
  money,
  avatar,
}: {
  parent: string;
  kids: (id: string) => TeamAgent[];
  collapsed: Set<string>;
  toggle: (id: string) => void;
  selected: string | null;
  onSelect: (id: string) => void;
  onAdd: (id: string) => void;
  matches: (m: TeamAgent) => boolean;
  downline: (id: string) => TeamAgent[];
  money: (n: number) => string;
  avatar: (m: TeamAgent, size?: string) => ReactNode;
}) {
  const list = kids(parent);
  if (!list.length || collapsed.has(parent)) return null;
  return (
    <ul>
      {list.map((m) => {
        const below = downline(m.id).length;
        const pct = m.target ? Math.round((m.month / m.target) * 100) : null;
        return (
          <li key={m.id}>
            <div
              className={`stx-node lvl-${levelOf(m.depth)}${selected === m.id ? " is-sel" : ""}${matches(m) ? "" : " is-dim"}${m.status !== "active" ? ` is-${m.status}` : ""}`}
              onClick={() => onSelect(m.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && onSelect(m.id)}
            >
              <Ring pct={pct} size={46}>
                {avatar(m)}
              </Ring>
              <span className={`stx-dot is-${m.status}`} title={m.status === "invited" ? "Awaiting first login" : m.status} />
              <div className="stx-node-txt">
                <b>{m.name}</b>
                <small>
                  <i className={`stx-lvl lvl-${levelOf(m.depth)}`}>L{m.depth}</i> {m.status === "invited" ? "Awaiting login" : m.status === "inactive" ? "Inactive" : pct !== null ? `${pct}% of target` : "No target"}
                </small>
                <small className="stx-node-val">{m.status === "invited" ? "Login sent" : `${money(m.month)} this month`}</small>
              </div>
              {m.status === "active" && (
                <button
                  type="button"
                  className="stx-node-add"
                  title={`Add an agent under ${m.name}`}
                  aria-label={`Add an agent under ${m.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onAdd(m.id);
                  }}
                >
                  <Icon name="plus" size={12} />
                </button>
              )}
              {below > 0 && (
                <button
                  type="button"
                  className="stx-node-toggle"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(m.id);
                  }}
                  aria-label={collapsed.has(m.id) ? `Show ${below} below` : "Hide team"}
                >
                  {collapsed.has(m.id) ? (
                    <>
                      <Icon name="users" size={10} /> {below}
                    </>
                  ) : (
                    <Icon name="chevronUp" size={10} />
                  )}
                </button>
              )}
            </div>
            <Branch parent={m.id} kids={kids} collapsed={collapsed} toggle={toggle} selected={selected} onSelect={onSelect} onAdd={onAdd} matches={matches} downline={downline} money={money} avatar={avatar} />
          </li>
        );
      })}
    </ul>
  );
}
