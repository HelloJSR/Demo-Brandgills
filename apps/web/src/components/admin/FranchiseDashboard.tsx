"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { Icon } from "@/components/icons/Icon";
import { PageHeader } from "@/components/ui/PageHeader";
import { ActionForm } from "@/components/admin/ActionForm";
import { FranchiseRoleFields, type FranchiseHolder } from "@/components/admin/FranchiseRoleFields";
import { SalesTargetFields } from "@/components/admin/SalesTargetFields";
import { ADMIN_CURRENCY_CODE } from "@/lib/format";
import { assignFranchisePartner, removeFranchiseRole } from "@/app/admin/sales/actions";
import { FRANCHISE_LABEL, type FranchiseKind } from "@brandgills/shared";

export interface FranchiseRow {
  id: string;
  profileId: string;
  name: string;
  active: boolean;
  ownPct: number;
  country: string;
  countryName: string;
  state: string | null;
  area: string;
  pct: number;
  covered: number;
  /** Money in the admin currency from here on. */
  areaSales: number;
  monthEarned: number;
  pending: number;
  target: { amount: number; pct: number | null; image: string | null; note: string | null } | null;
}
export interface FranchiseArea {
  key: string;
  label: string;
  sub: string;
  members: number;
  partner: { name: string; pct: number } | null;
}
type MemberOption = { id: string; name: string; country: string | null; state: string | null; place: string; role: string | null; active: boolean };

const money = (n: number) => `${ADMIN_CURRENCY_CODE} ${Math.round(n).toLocaleString("en-US")}`;
const sum = <T,>(list: T[], f: (x: T) => number) => list.reduce((a, x) => a + f(x), 0);
/** SVG coordinates rounded to 0.1 so the server and the browser draw the same numbers. */
const r1 = (v: number) => Math.round(v * 10) / 10;

function trend(change: number | null) {
  if (change === null) return <small>No earlier month yet</small>;
  const up = change >= 0;
  return (
    <small className={up ? "up" : "down"}>
      <Icon name={up ? "trendUp" : "trendDown"} size={13} /> {up ? "+" : ""}
      {change.toFixed(1)}% vs 30 days before
    </small>
  );
}

const CW = 760, CH = 240, PADL = 52, PADT = 16;

/**
 * Admin → State / Country Franchise Partners. Each thing has one place: the numbers in the
 * stat strip, the trend in the chart, who covers where in Coverage, edit / remove on the
 * table rows, and adding (existing member or new person) behind the one Add button.
 */
export function FranchiseDashboard({
  kind,
  canEdit,
  savedKey,
  rows,
  areas,
  weeks,
  commission,
  change,
  holders,
  members,
  memberOptions,
}: {
  kind: FranchiseKind;
  canEdit: boolean;
  savedKey: string | null;
  rows: FranchiseRow[];
  areas: FranchiseArea[];
  weeks: string[];
  /** Franchise commission per week (admin currency), oldest first. */
  commission: number[];
  change: { sales: number | null; commission: number | null };
  holders: FranchiseHolder[];
  members: { id: string; country: string | null; state: string | null }[];
  memberOptions: MemberOption[];
}) {
  const T = kind === "state" ? "State" : "Country";
  const word = kind === "state" ? "state" : "country";
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [hover, setHover] = useState<number | null>(null);
  // null = closed, "add" = new partner, otherwise the id of the partner being edited.
  const [drawer, setDrawer] = useState<string | null>(null);
  const [addMode, setAddMode] = useState<"pick" | "new">("pick");
  const [pickedMember, setPickedMember] = useState("");
  // Saving from the drawer comes back with a new ?saved= — close the drawer then.
  const [seenSaved, setSeenSaved] = useState(savedKey);
  if (savedKey !== seenSaved) {
    setSeenSaved(savedKey);
    setDrawer(null);
  }
  const editing = drawer && drawer !== "add" ? rows.find((r) => r.id === drawer) ?? null : null;
  const drawerOpen = drawer === "add" || !!editing;
  const open = (id: string) => {
    setPickedMember("");
    setAddMode("pick");
    setDrawer(id);
  };

  // Stat strip.
  const partnerCountries = new Set(rows.map((r) => r.country)).size;
  const avgPct = rows.length ? sum(rows, (r) => r.pct) / rows.length : 0;

  // Coverage.
  const withPartner = areas.filter((a) => a.partner).length;

  // Chart.
  const n = commission.length;
  const max = Math.max(...commission, 1) * 1.25;
  const xAt = (i: number) => r1(PADL + (i / Math.max(1, n - 1)) * (CW - PADL - 6));
  const yAt = (v: number) => r1(PADT + (1 - v / max) * (CH - PADT - 24));
  const pts = commission.map((v, i) => [xAt(i), yAt(v)] as const);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${p[0]} ${p[1]}`).join(" ");
  const avg = sum(commission, (v) => v) / Math.max(1, n);
  const h = hover ?? n - 1;
  const prev = commission[h - 1] ?? 0;
  const delta = prev > 0 ? ((commission[h] - prev) / prev) * 100 : null;
  const monthTicks = weeks.map((w, i) => ({ i, m: w.slice(0, 7) })).filter((w, i, all) => i === 0 || w.m !== all[i - 1].m);
  const tipX = pts[h][0] / CW, tipY = pts[h][1] / CH;

  // Table.
  const term = q.trim().toLowerCase();
  const countries = Array.from(new Map(rows.map((r) => [r.country, r.countryName])));
  const shown = rows.filter((r) => (!country || r.country === country) && (!term || `${r.name} ${r.area} ${r.countryName}`.toLowerCase().includes(term)));

  return (
    <div className="fd">
      <PageHeader
        title={`${FRANCHISE_LABEL[kind]}s`}
        actions={
          canEdit ? (
            <button type="button" className="btn btn-gold" onClick={() => open("add")}>
              <Icon name="plus" size={15} /> Add partner
            </button>
          ) : null
        }
      />
      <p className="fd-intro">A {FRANCHISE_LABEL[kind]} earns an extra % on every sale by the other sales members in their {word} — their own commission stays the same.</p>

      <section className="fd-stats">
        <div className="fd-stat">
          <span className="fd-lab">
            <i />
            {T} partners
          </span>
          <b>{rows.length}</b>
          <small>
            {partnerCountries} countr{partnerCountries === 1 ? "y" : "ies"} · avg. {avgPct.toFixed(2)}%
          </small>
        </div>
        <div className="fd-stat">
          <span className="fd-lab">
            <i className="soft" />
            Area sales · this month
          </span>
          <b>{money(sum(rows, (r) => r.areaSales))}</b>
          {trend(change.sales)}
        </div>
        <div className="fd-stat">
          <span className="fd-lab">
            <i />
            Franchise commission · this month
          </span>
          <b>{money(sum(rows, (r) => r.monthEarned))}</b>
          {trend(change.commission)}
        </div>
        <div className="fd-stat">
          <span className="fd-lab">
            <i className="soft" />
            Waiting approval
          </span>
          <b>{money(sum(rows, (r) => r.pending))}</b>
          <small>
            <Link href="/admin/sales/referrals?status=pending" className="fd-link">
              Open Referral Sales →
            </Link>
          </small>
        </div>
      </section>

      <div className="fd-row2">
        <section className="fd-card">
          <h2>Commission each week</h2>
          <p className="fd-sub">Franchise commission earned by {T.toLowerCase()} partners, last 6 months</p>
          <div className="fd-chart">
            <svg viewBox={`0 0 ${CW} ${CH}`} role="img" aria-label="Franchise commission per week, last 6 months" onMouseLeave={() => setHover(null)}>
              <defs>
                <linearGradient id={`fd-fade-${kind}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" className="fd-fade-top" />
                  <stop offset="1" className="fd-fade-bottom" />
                </linearGradient>
              </defs>
              {monthTicks.slice(1).map((t) => (
                <line key={t.i} className="fd-gl" x1={xAt(t.i)} x2={xAt(t.i)} y1={PADT - 8} y2={CH - 22} />
              ))}
              {[0, 0.5, 1].map((t) => (
                <text key={t} className="fd-yl" x="0" y={yAt(max * t) + 4}>
                  {max * t >= 1000 ? `${((max * t) / 1000).toFixed(1)}k` : Math.round(max * t)}
                </text>
              ))}
              <line className="fd-avg" x1={PADL} x2={CW} y1={yAt(avg)} y2={yAt(avg)} />
              <path d={`${path} L${pts[n - 1][0]} ${CH - 22} L${pts[0][0]} ${CH - 22} Z`} fill={`url(#fd-fade-${kind})`} />
              <path className="fd-line" d={path} />
              <line className="fd-hl" x1={pts[h][0]} x2={pts[h][0]} y1={PADT - 8} y2={CH - 22} />
              <circle className="fd-dot" cx={pts[h][0]} cy={pts[h][1]} r="5" />
              <rect
                x={PADL}
                y="0"
                width={CW - PADL}
                height={CH}
                fill="transparent"
                onMouseMove={(e) => {
                  const r = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                  if (!r) return;
                  const vx = ((e.clientX - r.left) / r.width) * CW;
                  setHover(Math.max(0, Math.min(n - 1, Math.round(((vx - PADL) / (CW - PADL - 6)) * (n - 1)))));
                }}
              />
            </svg>
            <div
              className={`fd-tip${tipY < 0.35 ? " below" : ""}`}
              style={{ left: `${r1(tipX * 100)}%`, top: `${r1(tipY * 100)}%`, "--tx": tipX > 0.85 ? "-100%" : tipX < 0.15 ? "0%" : "-50%" } as CSSProperties}
            >
              <b>{money(commission[h])}</b>
              {delta !== null && <span className={delta < 0 ? "down" : undefined}>{`${delta >= 0 ? "+" : ""}${delta.toFixed(1)}% vs week before`}</span>}
              <small>Week of {new Date(`${weeks[h]}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}</small>
            </div>
            <div className="fd-months">
              {monthTicks.map((t, k) => (
                <span key={t.m} style={{ left: `${r1((xAt(t.i) / CW) * 100)}%`, transform: xAt(t.i) / CW > 0.85 ? "translateX(-100%)" : undefined }} className={k === monthTicks.length - 1 ? "now" : undefined}>
                  {new Date(`${t.m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}
                </span>
              ))}
            </div>
          </div>
        </section>

        <section className="fd-card">
          <h2>Coverage</h2>
          <p className="fd-sub">
            {withPartner} of {areas.length} {kind === "state" ? "states" : "countries"} with sales members have a partner
          </p>
          <div className="fd-covbar">
            <i style={{ width: `${areas.length ? (withPartner / areas.length) * 100 : 0}%` }} />
          </div>
          <div className="fd-cov">
            {areas.map((a) => (
              <div key={a.key} className={`fd-covrow${a.partner ? " has" : ""}`}>
                <i />
                <div>
                  <b>{a.label}</b>
                  <small>{a.partner ? a.partner.name : `No partner · ${a.sub}`}</small>
                </div>
                <em>{a.partner ? `${a.partner.pct}%` : `${a.members} member${a.members === 1 ? "" : "s"}`}</em>
              </div>
            ))}
            {!areas.length && <p className="fd-sub">No sales members have a location yet.</p>}
          </div>
        </section>
      </div>

      <section className="fd-card">
        <div className="fd-thead">
          <div>
            <h2>Partners</h2>
            <p className="fd-sub">Their % is on top of their own commission</p>
          </div>
          <div className="fd-tools">
            <div className="toolbar-search">
              <Icon name="search" size={14} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search partner or ${word}`} aria-label="Search" />
            </div>
            {countries.length > 1 && (
              <select className="fd-select" value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country">
                <option value="">All countries</option>
                {countries.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        {shown.length === 0 ? (
          <div className="fd-empty">
            <b>{rows.length ? "No one matches" : `No ${FRANCHISE_LABEL[kind]}s yet`}</b>
            <span>{rows.length ? "Try another search." : "Use “Add partner” at the top."}</span>
          </div>
        ) : (
          <div className="fd-tbl">
            <table>
              <thead>
                <tr>
                  <th>Partner</th>
                  <th>{T}</th>
                  <th>Franchise %</th>
                  <th>Members</th>
                  <th>Area sales</th>
                  <th>Commission</th>
                  <th>Target &amp; reward</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className={r.active ? undefined : "off"}>
                    <td>
                      <div className="fd-two">
                        <Link href={`/admin/users/${r.profileId}`}>{r.name}</Link>
                        <small>Own commission {r.ownPct}%{r.active ? "" : " · inactive, not earning"}</small>
                      </div>
                    </td>
                    <td>
                      <div className="fd-two">
                        <span>{r.area}</span>
                        {kind === "state" && <small>{r.countryName}</small>}
                      </div>
                    </td>
                    <td>
                      <span className="fd-pct">{r.pct}%</span>
                    </td>
                    <td>{r.covered}</td>
                    <td>{money(r.areaSales)}</td>
                    <td>
                      <b className="fr-gold">{money(r.monthEarned)}</b>
                    </td>
                    <td>
                      {r.target ? (
                        <div className="fd-target" title={r.target.note ?? undefined}>
                          {r.target.image && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={r.target.image} alt="Reward" />
                          )}
                          <div>
                            <small>
                              {r.target.pct ?? 0}% of {money(r.target.amount)}
                            </small>
                            <span className="fd-bar">
                              <i style={{ width: `${Math.min(100, r.target.pct ?? 0)}%` }} />
                            </span>
                          </div>
                        </div>
                      ) : (
                        <small className="text-muted">No target</small>
                      )}
                    </td>
                    <td>
                      {canEdit && (
                        <div className="fd-acts">
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => open(r.id)}>
                            <Icon name="edit" size={13} /> Edit
                          </button>
                          <ActionForm
                            action={removeFranchiseRole.bind(null, r.profileId)}
                            submitLabel="Remove"
                            submitClassName="btn btn-ghost btn-sm"
                            inline
                            confirmMessage={`Remove ${r.name} as ${FRANCHISE_LABEL[kind]} for ${r.area}? They stay a sales member with their own commission; what they've earned stays theirs.`}
                          />
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {drawerOpen && (
        <>
          <div className="fd-veil" onClick={() => setDrawer(null)} />
          <aside className="fd-drawer" role="dialog" aria-modal="true" aria-label={editing ? `Edit ${editing.name}` : `Add ${FRANCHISE_LABEL[kind]}`}>
            <div className="fd-dh">
              <b>{editing ? `Edit ${editing.name}` : `Add ${FRANCHISE_LABEL[kind]}`}</b>
              <button type="button" className="icon-btn" onClick={() => setDrawer(null)} aria-label="Close">
                <Icon name="close" size={16} />
              </button>
            </div>
            {!editing && (
              <div className="fd-mode">
                <div className="fd-pick" role="tablist" aria-label="Who">
                  <button type="button" role="tab" aria-selected={addMode === "pick"} className={addMode === "pick" ? "on" : undefined} onClick={() => setAddMode("pick")}>
                    Existing sales member
                  </button>
                  <button type="button" role="tab" aria-selected={addMode === "new"} className={addMode === "new" ? "on" : undefined} onClick={() => setAddMode("new")}>
                    New person
                  </button>
                </div>
              </div>
            )}
            {!editing && addMode === "new" ? (
              <div className="fd-db">
                <div className="fd-sect">
                  <h5>New person</h5>
                  <p className="fd-sub">
                    A new person needs a sales account first — name, e-mail, mobile and location, and they get an invite to set their password. The add form opens with the {FRANCHISE_LABEL[kind]} role already picked.
                  </p>
                  <div>
                    <Link href={`/admin/sales/new?role=${kind}`} className="btn btn-gold btn-sm">
                      Open the add form <Icon name="chevronRight" size={13} />
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              <ActionForm
                key={editing ? `e:${editing.id}` : "add"}
                action={assignFranchisePartner}
                submitLabel={editing ? "Save changes" : "Add partner"}
                pendingLabel="Saving…"
                className="fd-form"
                redirectTo={`/admin/users/${kind}-partners?saved=${(Number(savedKey) || 0) + 1}`}
              >
                <input type="hidden" name="stay" value="1" />
                <div className="fd-db">
                  <div className="fd-sect">
                    <h5>Person</h5>
                    {editing ? (
                      <>
                        <input type="hidden" name="member_id" value={editing.profileId} />
                        <div className="fd-two">
                          <b>{editing.name}</b>
                          <small>Own commission {editing.ownPct}% — stays as it is.</small>
                        </div>
                      </>
                    ) : (
                      <div className="field">
                        <label htmlFor="fd-member">Sales member</label>
                        <select id="fd-member" name="member_id" required value={pickedMember} onChange={(e) => setPickedMember(e.target.value)}>
                          <option value="" disabled>
                            Choose a sales member…
                          </option>
                          {memberOptions.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} · {m.place}
                              {m.role ? ` · now ${m.role}` : ""}
                              {m.active ? "" : " · inactive"}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                  <div className="fd-sect">
                    <h5>
                      {T} and %
                    </h5>
                    {(() => {
                      const picked = memberOptions.find((m) => m.id === pickedMember);
                      const presetCountry = editing?.country ?? picked?.country ?? null;
                      const presetState = editing ? editing.state : kind === "state" && picked ? picked.state : null;
                      return (
                        <FranchiseRoleFields
                          key={`${pickedMember}:${presetCountry ?? ""}:${presetState ?? ""}`}
                          selfId={editing?.profileId ?? (pickedMember || null)}
                          role={kind}
                          country={presetCountry}
                          state={presetState}
                          pct={editing?.pct ?? null}
                          holders={holders}
                          members={members}
                          hideMember
                          lockRole
                        />
                      );
                    })()}
                  </div>
                  <div className="fd-sect">
                    <h5>Monthly target (optional)</h5>
                    <div className="field" style={{ maxWidth: 260 }}>
                      <label htmlFor="fd-target">Target ({ADMIN_CURRENCY_CODE}) — sales in their area</label>
                      <input id="fd-target" name="target" type="number" min="0" step="1" defaultValue={editing?.target?.amount ?? ""} />
                    </div>
                    <SalesTargetFields note={editing?.target?.note} bannerUrl={editing?.target?.image} />
                  </div>
                </div>
              </ActionForm>
            )}
          </aside>
        </>
      )}
    </div>
  );
}
