"use client";

import { useMemo, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { MonthBars, Ring, Sparkline } from "./charts";
import { FirstLoginPreview } from "./flows";
import { AddAgentSheet, type AgentDraft } from "./agent-form";
import { DEFAULT_RATE, ME, MONTHS, OVERRIDES, SEED, initials, money, sampleCode, sampleOtp, short, type Member } from "./data";

// Temporary prototype — Sales → My Team: hero, KPIs with trends, the team as
// an org chart (target rings, levels, collapse, zoom), leaderboard, activity,
// a member drawer (overview / team / sales) and the "Add sales agent" wizard.

const levelOf = (d: number) => Math.min(d, 3);

export function SalesTeamProto() {
  const [members, setMembers] = useState<Member[]>(SEED);
  const [view, setView] = useState<"chart" | "list">("chart");
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<"overview" | "team" | "sales">("overview");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [zoom, setZoom] = useState(0.8);
  const [adding, setAdding] = useState<string | null>(null);
  const [firstLogin, setFirstLogin] = useState<Member | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3800);
  };

  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const kids = (id: string) => members.filter((m) => m.sponsorId === id);
  const depthOf = (id: string): number => {
    let d = 0;
    let cur = byId.get(id);
    while (cur && d < 50) {
      d++;
      cur = cur.sponsorId && cur.sponsorId !== "me" ? byId.get(cur.sponsorId) : undefined;
    }
    return d;
  };
  const downline = (id: string): Member[] => kids(id).flatMap((k) => [k, ...downline(k.id)]);
  const pathTo = (id: string): Member[] => {
    const out: Member[] = [];
    let cur = byId.get(id);
    while (cur) {
      out.unshift(cur);
      cur = cur.sponsorId && cur.sponsorId !== "me" ? byId.get(cur.sponsorId) : undefined;
    }
    return out;
  };

  // KPIs
  const teamHistory = MONTHS.map((_, i) => members.reduce((n, m) => n + (m.history[i] ?? 0), 0));
  const teamMonth = teamHistory[teamHistory.length - 1];
  const lastMonth = teamHistory[teamHistory.length - 2] || 1;
  const growth = Math.round(((teamMonth - lastMonth) / lastMonth) * 100);
  const teamTotal = members.reduce((n, m) => n + m.total, 0);
  const overrideOf = (m: Member, field: "total" | "month") => {
    const d = depthOf(m.id);
    return d <= OVERRIDES.length ? (m[field] * OVERRIDES[d - 1]) / 100 : 0;
  };
  const overridesAll = members.reduce((n, m) => n + overrideOf(m, "total"), 0);
  const overridesHistory = MONTHS.map((_, i) => members.reduce((n, m) => n + ((m.history[i] ?? 0) * (depthOf(m.id) <= OVERRIDES.length ? OVERRIDES[depthOf(m.id) - 1] : 0)) / 100, 0));
  const active = members.filter((m) => m.status === "active").length;
  const growthHistory = MONTHS.map((_, i) => members.filter((m) => m.joined.slice(5, 7) <= String(5 + i).padStart(2, "0")).length);
  const leaders = [...members].filter((m) => m.status === "active").sort((a, b) => b.month - a.month).slice(0, 5);
  const activity = useMemo(() => {
    const ev: { when: string; text: string; icon: "dirham" | "users" | "mail"; who: Member }[] = [];
    for (const m of members) {
      for (const s of m.sales.slice(0, 1)) ev.push({ when: s.date, text: `sold ${s.item} to ${s.customer} · ${money(s.amount)}`, icon: "dirham", who: m });
      ev.push({ when: m.joined, text: m.status === "invited" ? "was added — awaiting first login" : "joined the team", icon: m.status === "invited" ? "mail" : "users", who: m });
    }
    return ev.sort((a, b) => (a.when < b.when ? 1 : -1)).slice(0, 7);
  }, [members]);

  const q = query.trim().toLowerCase();
  const matches = (m: Member) => !q || m.name.toLowerCase().includes(q) || m.code.toLowerCase().includes(q);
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

  const addAgent = (d: AgentDraft): Member => {
    const m: Member = { id: `new-${Date.now()}`, name: d.name, email: d.email, phone: d.phone || undefined, otp: sampleOtp(), code: "PENDING", sponsorId: d.sponsorId, joined: new Date().toISOString().slice(0, 10), status: "invited", month: 0, total: 0, target: null, history: [0, 0, 0, 0, 0, 0], sales: [] };
    setMembers((ms) => [...ms, m]);
    setCollapsed((s) => {
      const n = new Set(s);
      n.delete(d.sponsorId);
      return n;
    });
    setSelected(m.id);
    setTab("overview");
    return m;
  };
  const resend = (m: Member) => {
    const otp = sampleOtp();
    setMembers((ms) => ms.map((x) => (x.id === m.id ? { ...x, otp } : x)));
    flash(`New login details sent to ${m.email}.`);
  };
  const activate = (id: string) => {
    setMembers((ms) => ms.map((x) => (x.id === id ? { ...x, status: "active", code: x.code === "PENDING" ? sampleCode() : x.code } : x)));
    setFirstLogin(null);
    flash("Password set — the agent is now active in your team.");
  };

  const sel = selected ? byId.get(selected) ?? null : null;
  const selPct = sel?.target ? Math.round((sel.month / sel.target) * 100) : null;

  return (
    <div className="stx">
      {/* Hero */}
      <section className="stx-hero">
        <span className="stx-hero-glow" aria-hidden />
        <div className="stx-hero-who">
          <span className="stx-av xl lvl-0">{initials(ME.name)}</span>
          <div>
            <span className="stx-eyebrow">
              <Icon name="star" size={12} /> {ME.tier}
            </span>
            <h1>Your sales team</h1>
            <p>
              {members.length} agents across {Math.max(0, ...members.map((m) => depthOf(m.id)))} levels · {active} active · referral code <b>{ME.code}</b>
            </p>
          </div>
        </div>
        <div className="stx-hero-actions">
          <button type="button" className="btn btn-secondary" onClick={() => flash("Referral link copied.")}>
            <Icon name="link" size={14} /> Share referral link
          </button>
          <button type="button" className="btn btn-gold" onClick={() => setAdding("me")}>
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
          <b>{members.length}</b>
          <div className="stx-kpi-foot">
            <em>{kids("me").length} direct · {members.length - kids("me").length} below</em>
            <Sparkline values={growthHistory} />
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
            <em className={growth >= 0 ? "up" : "down"}>
              <Icon name={growth >= 0 ? "trendUp" : "trendDown"} size={12} /> {growth >= 0 ? "+" : ""}
              {growth}% vs last month
            </em>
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
            <em>{members.reduce((n, m) => n + m.sales.length, 0)} recent deals</em>
            <Sparkline values={teamHistory.map((_, i) => teamHistory.slice(0, i + 1).reduce((a, b) => a + b, 0))} />
          </div>
        </div>
        <div className="stx-kpi is-gold">
          <div className="stx-kpi-top">
            <span className="stx-kpi-ic">
              <Icon name="dirham" size={15} />
            </span>
            <small>Your team overrides</small>
          </div>
          <b>{money(overridesAll)}</b>
          <div className="stx-kpi-foot">
            <em>{OVERRIDES.map((p, i) => `L${i + 1} ${p}%`).join(" · ")}</em>
            <Sparkline values={overridesHistory} />
          </div>
        </div>
      </section>

      {/* Commission strip */}
      <section className="stx-rates">
        <div className="stx-rate">
          <small>Your rate</small>
          <b>{ME.commission}%</b>
        </div>
        {OVERRIDES.map((p, i) => (
          <div className="stx-rate" key={`L${i + 1}`}>
            <small>L{i + 1} override</small>
            <b>{p}%</b>
          </div>
        ))}
        <div className="stx-rate">
          <small>New agents</small>
          <b>{DEFAULT_RATE}%</b>
        </div>
        <p>
          <Icon name="lock" size={13} /> Rates are set by BrandGills. Adding agents never changes yours.
        </p>
      </section>

      <div className="stx-grid">
        {/* Team */}
        <section className="stx-card stx-team">
          <div className="stx-toolbar">
            <div className="stx-seg" role="tablist">
              <button type="button" className={view === "chart" ? "active" : ""} onClick={() => setView("chart")}>
                <Icon name="grid" size={13} /> Hierarchy
              </button>
              <button type="button" className={view === "list" ? "active" : ""} onClick={() => setView("list")}>
                <Icon name="list" size={13} /> List
              </button>
            </div>
            <label className="stx-search">
              <Icon name="search" size={14} />
              <input type="search" placeholder="Find an agent or code" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            {view === "chart" && (
              <div className="stx-tools">
                <button type="button" title="Collapse all" onClick={() => setCollapsed(new Set(members.filter((m) => kids(m.id).length).map((m) => m.id)))}>
                  <Icon name="chevronUp" size={14} />
                </button>
                <button type="button" title="Expand all" onClick={() => setCollapsed(new Set())}>
                  <Icon name="chevronDown" size={14} />
                </button>
                <span />
                <button type="button" title="Zoom out" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(1)))}>
                  <Icon name="zoomOut" size={14} />
                </button>
                <b>{Math.round(zoom * 100)}%</b>
                <button type="button" title="Zoom in" onClick={() => setZoom((z) => Math.min(1.3, +(z + 0.1).toFixed(1)))}>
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
                      <div className="stx-node is-me">
                        <Ring pct={null} size={48}>
                          <span className="stx-av lvl-0">{initials(ME.name)}</span>
                        </Ring>
                        <div className="stx-node-txt">
                          <b>You</b>
                          <small>{ME.tier}</small>
                          <small className="stx-node-val">{money(teamMonth)} team · this month</small>
                        </div>
                        <button type="button" className="stx-node-add" title="Add an agent under you" onClick={() => setAdding("me")}>
                          <Icon name="plus" size={12} />
                        </button>
                      </div>
                      <Branch parent="me" kids={kids} depthOf={depthOf} collapsed={collapsed} toggle={toggle} selected={selected} onSelect={open} onAdd={setAdding} matches={matches} downline={downline} />
                    </li>
                  </ul>
                </div>
              </div>
              <div className="stx-legend">
                <span>
                  <i className="lvl-1" /> L1 · earns you {OVERRIDES[0]}%
                </span>
                <span>
                  <i className="lvl-2" /> L2 · earns you {OVERRIDES[1]}%
                </span>
                <span>
                  <i className="lvl-3" /> L3+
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
                  {members.filter(matches).map((m) => (
                    <tr key={m.id} className={selected === m.id ? "is-sel" : ""} onClick={() => open(m.id)}>
                      <td>
                        <span className="stx-cell-who">
                          <span className={`stx-av sm lvl-${levelOf(depthOf(m.id))}`}>{initials(m.name)}</span>
                          <span>
                            <b>{m.name}</b>
                            <small>{m.code}</small>
                          </span>
                          {m.status !== "active" && <i className={`stx-pill is-${m.status}`}>{m.status === "invited" ? "Awaiting login" : "Inactive"}</i>}
                        </span>
                      </td>
                      <td>
                        <i className={`stx-lvl lvl-${levelOf(depthOf(m.id))}`}>L{depthOf(m.id)}</i>
                      </td>
                      <td>{m.sponsorId === "me" ? "You" : byId.get(m.sponsorId ?? "")?.name}</td>
                      <td>{downline(m.id).length || "—"}</td>
                      <td>
                        <Sparkline values={m.history} width={80} height={24} />
                      </td>
                      <td className="n">{money(m.month)}</td>
                      <td className="n">{money(m.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Side: leaderboard + activity */}
        <aside className="stx-side">
          <section className="stx-card">
            <h3 className="stx-card-title">
              <Icon name="star" size={14} /> Top performers · {MONTHS[MONTHS.length - 1]}
            </h3>
            <ol className="stx-leaders">
              {leaders.map((m, i) => (
                <li key={m.id}>
                  <button type="button" onClick={() => open(m.id)}>
                    <span className={`stx-medal m-${i + 1}`}>{i + 1}</span>
                    <span className={`stx-av sm lvl-${levelOf(depthOf(m.id))}`}>{initials(m.name)}</span>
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
          </section>
          <section className="stx-card">
            <h3 className="stx-card-title">
              <Icon name="bell" size={14} /> Team activity
            </h3>
            <ul className="stx-feed">
              {activity.map((a, i) => (
                <li key={`${a.who.id}-${i}`}>
                  <span className={`stx-feed-ic ${a.icon}`}>
                    <Icon name={a.icon} size={12} />
                  </span>
                  <span>
                    <button type="button" onClick={() => open(a.who.id)}>
                      {a.who.name}
                    </button>{" "}
                    {a.text}
                    <small>{a.when}</small>
                  </span>
                </li>
              ))}
            </ul>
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
                <span className={`stx-av lg lvl-${levelOf(depthOf(sel.id))}`}>{initials(sel.name)}</span>
              </Ring>
              <div>
                <b>{sel.name}</b>
                <small>
                  {sel.code === "PENDING" ? "Code after first login" : sel.code} · joined {sel.joined}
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
                  <small>Login details and a one-time password went to {sel.email}. It works once and expires in 72 hours.</small>
                </span>
                <div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => resend(sel)}>
                    <Icon name="refresh" size={13} /> Resend
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setFirstLogin(sel)}>
                    <Icon name="eye" size={13} /> Preview first login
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
                    <small>Earns you</small>
                    <b>{money(overrideOf(sel, "total"))}</b>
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
                  <MonthBars values={sel.history} labels={MONTHS} />
                </div>
                <dl className="stx-facts">
                  <dt>Level</dt>
                  <dd>
                    L{depthOf(sel.id)} {depthOf(sel.id) <= OVERRIDES.length && <em className="stx-earn">earns you {OVERRIDES[depthOf(sel.id) - 1]}%</em>}
                  </dd>
                  <dt>Reports to</dt>
                  <dd>{sel.sponsorId === "me" ? "You" : byId.get(sel.sponsorId ?? "")?.name}</dd>
                  <dt>E-mail</dt>
                  <dd>{sel.email ?? "—"}</dd>
                  <dt>Mobile</dt>
                  <dd>{sel.phone ?? "—"}</dd>
                  <dt>Commission</dt>
                  <dd>{DEFAULT_RATE}% standard</dd>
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
                          <span className={`stx-av sm lvl-${levelOf(depthOf(k.id))}`}>{initials(k.name)}</span>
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
                      <li key={s.customer + s.date}>
                        <span className="stx-sale-ic">
                          <Icon name="dirham" size={13} />
                        </span>
                        <span>
                          <b>{s.customer}</b>
                          <small>
                            {s.item} · {s.date}
                          </small>
                        </span>
                        <span className="stx-sale-amt">
                          <b>{money(s.amount)}</b>
                          <i className={`stx-pill is-${s.status.toLowerCase()}`}>{s.status}</i>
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
              <button type="button" className="btn btn-gold btn-sm" onClick={() => setAdding(sel.id)}>
                <Icon name="plus" size={13} /> Add agent under {sel.name.split(" ")[0]}
              </button>
            </div>
          </aside>
        </div>
      )}

      {adding !== null && (
        <AddAgentSheet
          startSponsor={adding}
          members={members}
          depthOf={depthOf}
          onAdd={addAgent}
          onClose={() => setAdding(null)}
          onPreviewLogin={(m) => {
            setAdding(null);
            setFirstLogin(m);
          }}
        />
      )}

      {firstLogin && <FirstLoginPreview member={byId.get(firstLogin.id) ?? firstLogin} onDone={() => activate(firstLogin.id)} onClose={() => setFirstLogin(null)} />}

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
  depthOf,
  collapsed,
  toggle,
  selected,
  onSelect,
  onAdd,
  matches,
  downline,
}: {
  parent: string;
  kids: (id: string) => Member[];
  depthOf: (id: string) => number;
  collapsed: Set<string>;
  toggle: (id: string) => void;
  selected: string | null;
  onSelect: (id: string) => void;
  onAdd: (id: string) => void;
  matches: (m: Member) => boolean;
  downline: (id: string) => Member[];
}) {
  const list = kids(parent);
  if (!list.length || collapsed.has(parent)) return null;
  return (
    <ul>
      {list.map((m) => {
        const d = depthOf(m.id);
        const below = downline(m.id).length;
        const pct = m.target ? Math.round((m.month / m.target) * 100) : null;
        return (
          <li key={m.id}>
            <div
              className={`stx-node lvl-${levelOf(d)}${selected === m.id ? " is-sel" : ""}${matches(m) ? "" : " is-dim"}${m.status !== "active" ? ` is-${m.status}` : ""}`}
              onClick={() => onSelect(m.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && onSelect(m.id)}
            >
              <Ring pct={pct} size={46}>
                <span className={`stx-av lvl-${levelOf(d)}`}>{initials(m.name)}</span>
              </Ring>
              <span className={`stx-dot is-${m.status}`} title={m.status} />
              <div className="stx-node-txt">
                <b>{m.name}</b>
                <small>
                  <i className={`stx-lvl lvl-${levelOf(d)}`}>L{d}</i> {m.status === "invited" ? "Awaiting login" : m.status === "inactive" ? "Inactive" : `${pct !== null ? `${pct}% of target` : "No target"}`}
                </small>
                <small className="stx-node-val">{m.status === "invited" ? "Invite sent" : `${money(m.month)} this month`}</small>
              </div>
              <button
                type="button"
                className="stx-node-add"
                title={`Add an agent under ${m.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onAdd(m.id);
                }}
              >
                <Icon name="plus" size={12} />
              </button>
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
            <Branch parent={m.id} kids={kids} depthOf={depthOf} collapsed={collapsed} toggle={toggle} selected={selected} onSelect={onSelect} onAdd={onAdd} matches={matches} downline={downline} />
          </li>
        );
      })}
    </ul>
  );
}
