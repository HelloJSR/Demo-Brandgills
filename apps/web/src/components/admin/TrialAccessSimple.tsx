"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import type { AdminActionState } from "@/components/admin/ActionForm";
import type { TrialAccessRow } from "@/app/admin/trial/actions";

export interface SimpleItem {
  key: string;
  title: string;
  description: string;
  /** Lock points (rule.*) can't be switched off — Inactive means "normal credit price". */
  rule: boolean;
}
export interface SimpleModule {
  id: string;
  title: string;
  icon: string;
  items: SimpleItem[];
}
type Row = { active: boolean; days: number | null; limit: number | null; per: "total" | "day" | "week" };
export interface PortalAccess {
  id: "brand" | "agency" | "creator";
  label: string;
  sub: string;
  icon: IconName;
  /** none = no trial yet (Save creates it); reverse = was a reverse trial (Save makes it standard). */
  state: "ok" | "none" | "reverse";
  /** New accounts get the trial. */
  on: boolean;
  trialDays: number;
  modules: SimpleModule[];
  always: string[];
  countable: Record<string, string>;
  initial: Record<string, Row>;
}

const PER = { total: "in the whole trial", day: "per day", week: "per week" } as const;
/** Singular / plural for the functions that can be counted. */
const UNIT: Record<string, [string, string]> = {
  "brand.campaign_create": ["campaign", "campaigns"],
  "rule.creator_profile": ["creator profile", "creator profiles"],
  "rule.campaign_apply": ["application", "applications"],
  "brand.marketing_whatsapp": ["WhatsApp message", "WhatsApp messages"],
  "brand.marketing_email": ["e-mail", "e-mails"],
};
const unitOf = (key: string, n: number, noun: string) => (UNIT[key] ? UNIT[key][n === 1 ? 0 : 1] : noun);
const clamp = (v: unknown, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(v)) || lo));
type Draft = { on: boolean; days: number; rows: Record<string, Row> };

// Admin → Trial Version → "What's in the free trial?": pick Brand, Agency or
// Creator, the trial length, then one Active / Inactive switch per function —
// and, when Active, for how many days and how many times.
export function TrialAccessPage({ portals, initialPortal, action }: { portals: PortalAccess[]; initialPortal: PortalAccess["id"]; action: (portal: PortalAccess["id"], rows: TrialAccessRow[], trialDays: number, on: boolean) => Promise<AdminActionState> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [who, setWho] = useState(initialPortal);
  const P = portals.find((p) => p.id === who) ?? portals[0];
  const fresh = () => Object.fromEntries(portals.map((p) => [p.id, { on: p.on, days: p.trialDays, rows: p.initial }])) as Record<string, Draft>;
  const [saved, setSaved] = useState(fresh);
  const [drafts, setDrafts] = useState(fresh);
  // New data from the server (after saving, or another admin's change) resets the lists.
  const key = JSON.stringify(portals.map((p) => [p.id, p.on, p.trialDays, p.initial]));
  const [seen, setSeen] = useState(key);
  if (seen !== key) {
    setSeen(key);
    setSaved(fresh());
    setDrafts(fresh());
  }
  const [q, setQ] = useState("");
  /** The one row whose "how long / how many" editor is open. */
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState<AdminActionState>(undefined);
  const d = drafts[P.id];
  const rows = d.rows;
  const items = useMemo(() => P.modules.flatMap((m) => m.items), [P]);
  const dirty = JSON.stringify(d) !== JSON.stringify(saved[P.id]);
  const onCount = items.filter((i) => rows[i.key]?.active).length;
  const who1 = P.label.toLowerCase();

  const setDraft = (patch: Partial<Draft>) => {
    setMsg(undefined);
    setDrafts((p) => ({ ...p, [P.id]: { ...p[P.id], ...patch } }));
  };
  const set = (k: string, patch: Partial<Row>) => setDraft({ rows: { ...rows, [k]: { ...rows[k], ...patch } } });
  const setMany = (keys: string[], active: boolean) => setDraft({ rows: { ...rows, ...Object.fromEntries(keys.map((k) => [k, { ...rows[k], active }])) } });
  const setLength = (n: number) => {
    const days = clamp(n, 1, 90);
    // A feature can't last longer than the trial itself.
    const fitted = Object.fromEntries(Object.entries(rows).map(([k, r]) => [k, r.days !== null && r.days >= days ? { ...r, days: null } : r]));
    setDraft({ days, rows: fitted });
  };
  const save = () =>
    start(async () => {
      const res = await action(P.id, items.map((i) => ({ key: i.key, ...rows[i.key] })), d.days, d.on);
      setMsg(res);
      if (res?.success) {
        setSaved((p) => ({ ...p, [P.id]: d }));
        router.refresh();
      }
    });


  const ql = q.trim().toLowerCase();
  const shown = P.modules.map((m) => ({ ...m, items: m.items.filter((i) => !ql || `${i.title} ${i.description}`.toLowerCase().includes(ql)) })).filter((m) => m.items.length);
  const dayChip = (r: Row) => (r.days ? `First ${r.days} day${r.days === 1 ? "" : "s"}` : "Whole trial");
  const countChip = (k: string, r: Row) => (r.limit === null ? "No limit" : `${r.limit} ${unitOf(k, r.limit, P.countable[k])}${r.per === "total" ? "" : ` ${PER[r.per]}`}`);
  // The summary only lists what needs reading: functions with a time or a quantity limit.
  const limited = items.filter((i) => rows[i.key].active && (rows[i.key].days !== null || (i.key in P.countable && rows[i.key].limit !== null)));
  const off = items.filter((i) => !rows[i.key].active);

  return (
    <div className="tv-ax">
      <div className="tv-ax-ph">
        <h2>What&apos;s in the free trial?</h2>
        <p>
          Pick who, switch each feature <b>Active</b> (free during the trial) or <b>Inactive</b> (locked until they buy a plan), then press <b>Save</b>.
        </p>
      </div>

      <div className="tv-ax-who" role="radiogroup" aria-label="Who is this trial for">
        {portals.map((p) => {
          const pd = drafts[p.id];
          const n = p.modules.flatMap((m) => m.items).filter((i) => pd.rows[i.key]?.active).length;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={who === p.id}
              className={`tv-ax-whob${who === p.id ? " on" : ""}`}
              onClick={() => {
                setWho(p.id);
                setQ("");
                setOpen(null);
                setMsg(undefined);
              }}
            >
              <span className="ic">
                <Icon name={p.icon} size={20} />
              </span>
              <span className="tx">
                <b>{p.label}</b>
                <small>{pd.on ? `Trial on · ${pd.days} days · ${n} features` : p.state === "none" ? "No trial yet" : "Trial off"}</small>
              </span>
              {JSON.stringify(pd) !== JSON.stringify(saved[p.id]) && <span className="tv-ax-unsaved">Unsaved</span>}
              <span className={`tv-ax-state${pd.on ? " on" : ""}`}>{pd.on ? "On" : "Off"}</span>
            </button>
          );
        })}
      </div>

      <div className="tv-ax-basics">
        <div className="cell">
          <span className="lbl">Free trial for {P.label}s</span>
          <button type="button" className={`tv-ax-sw big${d.on ? " on" : ""}`} onClick={() => setDraft({ on: !d.on })} aria-pressed={d.on} aria-label={`${P.label} free trial: ${d.on ? "Active" : "Inactive"}`}>
            <span className="track" />
            <span className="lbl">{d.on ? "Active" : "Inactive"}</span>
          </button>
          <small>{d.on ? `Every new ${who1} account gets it.` : P.state === "none" ? "Switch it Active and press Save to start it." : `New ${who1} accounts don't get a trial.`}</small>
        </div>
        <div className="cell">
          <span className="lbl">Trial length</span>
          <span className="tv-ax-step lg">
            <button type="button" onClick={() => setLength(d.days - 1)} aria-label="Fewer days">
              −
            </button>
            <input value={d.days} onChange={(e) => e.target.value !== "" && setLength(Number(e.target.value))} inputMode="numeric" aria-label="Trial days" />
            <button type="button" onClick={() => setLength(d.days + 1)} aria-label="More days">
              +
            </button>
            <span className="u">days</span>
          </span>
          <span className="tv-ax-chips">
            {[7, 14, 30].map((n) => (
              <button key={n} type="button" className={d.days === n ? "on" : ""} onClick={() => setLength(n)}>
                {n} days
              </button>
            ))}
          </span>
        </div>
      </div>

      <div className="tv-ax-grid">
        <div className="tv-ax-list">
          <div className="tv-ax-tools">
            <label className="tv-ax-search">
              <Icon name="search" size={15} />
              <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a feature, e.g. campaign" aria-label="Find a feature" />
            </label>
            <span className="tv-ax-sp" />
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMany(items.map((i) => i.key), true)}>
              All active
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMany(items.map((i) => i.key), false)}>
              All inactive
            </button>
          </div>

          {shown.length === 0 && <div className="tv-ax-empty">No feature called “{q}”.</div>}
          {shown.map((m) => {
            const n = m.items.filter((i) => rows[i.key]?.active).length;
            const allOn = n === m.items.length;
            return (
              <div key={m.id} className="tv-ax-mod">
                <div className="tv-ax-mod-h">
                  <span className="ic">
                    <Icon name={m.icon as IconName} size={16} />
                  </span>
                  <div>
                    <b>{m.title}</b>
                    <small>
                      {n} of {m.items.length} active
                    </small>
                  </div>
                  <span className="tv-ax-sp" />
                  <span className="tv-ax-allsw">
                    All
                    <button type="button" className={`tv-ax-sw${allOn ? " on" : n ? " part" : ""}`} onClick={() => setMany(m.items.map((i) => i.key), !allOn)} aria-pressed={allOn} aria-label={`All of ${m.title}: ${allOn ? "Active" : "Inactive"}`}>
                      <span className="track" />
                    </button>
                  </span>
                </div>
                {m.items.map((i) => {
                  const r = rows[i.key];
                  const canCount = i.key in P.countable;
                  const editing = open === i.key && r.active;
                  const preset = r.days === null || [1, 3, 7].includes(r.days);
                  return (
                    <div key={i.key} className={`tv-ax-row${r.active ? " on" : " off"}`}>
                      <div className="top">
                        <div className="nm">
                          <b>{i.title}</b>
                          <span>{r.active ? i.description : i.rule ? "Not free in the trial — it costs the normal credits." : "Locked until they buy a plan."}</span>
                        </div>
                        {r.active && (
                          <button type="button" className={`tv-ax-chip${editing ? " open" : ""}`} onClick={() => setOpen(editing ? null : i.key)} aria-expanded={editing} title="Change how long and how many">
                            <Icon name="clock" size={13} /> {dayChip(r)}
                            {canCount && (
                              <>
                                <i />
                                {countChip(i.key, r)}
                              </>
                            )}
                            <Icon name="chevronDown" size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          className={`tv-ax-sw${r.active ? " on" : ""}`}
                          onClick={() => {
                            set(i.key, { active: !r.active });
                            if (r.active && open === i.key) setOpen(null);
                          }}
                          aria-pressed={r.active}
                          aria-label={`${i.title}: ${r.active ? "Active" : "Inactive"}`}
                        >
                          <span className="track" />
                          <span className="lbl">{r.active ? "Active" : "Inactive"}</span>
                        </button>
                      </div>
                      {editing && (
                        <div className="tv-ax-rule">
                          <div className="grp">
                            <span className="q">For how long?</span>
                            <select className="input" value={r.days === null ? "all" : preset ? String(r.days) : "custom"} onChange={(e) => set(i.key, { days: e.target.value === "all" ? null : e.target.value === "custom" ? Math.min(d.days - 1, 2) : Number(e.target.value) })} aria-label="For how long">
                              <option value="all">Whole trial ({d.days} days)</option>
                              {[1, 3, 7].filter((x) => x < d.days).map((x) => (
                                <option key={x} value={x}>
                                  First {x} day{x > 1 ? "s" : ""}
                                </option>
                              ))}
                              {d.days > 2 && <option value="custom">Choose days…</option>}
                            </select>
                            {!preset && r.days !== null && (
                              <>
                                <span className="tv-ax-step">
                                  <button type="button" onClick={() => set(i.key, { days: clamp(r.days! - 1, 1, d.days - 1) })} aria-label="Fewer days">
                                    −
                                  </button>
                                  <input value={r.days} onChange={(e) => e.target.value !== "" && set(i.key, { days: clamp(e.target.value, 1, d.days - 1) })} inputMode="numeric" aria-label="Days" />
                                  <button type="button" onClick={() => set(i.key, { days: clamp(r.days! + 1, 1, d.days - 1) })} aria-label="More days">
                                    +
                                  </button>
                                </span>
                                days
                              </>
                            )}
                          </div>
                          {canCount && (
                            <div className="grp">
                              <span className="q">How many?</span>
                              {r.limit !== null && (
                                <>
                                  <span className="tv-ax-step">
                                    <button type="button" onClick={() => set(i.key, { limit: clamp(r.limit! - 1, 1, 1_000_000) })} aria-label="Less">
                                      −
                                    </button>
                                    <input value={r.limit} onChange={(e) => e.target.value !== "" && set(i.key, { limit: clamp(e.target.value, 1, 1_000_000) })} inputMode="numeric" aria-label={`How many ${P.countable[i.key]}`} />
                                    <button type="button" onClick={() => set(i.key, { limit: clamp(r.limit! + 1, 1, 1_000_000) })} aria-label="More">
                                      +
                                    </button>
                                  </span>
                                  <span className="unit">{unitOf(i.key, r.limit, P.countable[i.key])}</span>
                                  <select className="input" value={r.per} onChange={(e) => set(i.key, { per: e.target.value as Row["per"] })} aria-label="Counted">
                                    {Object.entries(PER).map(([v, t]) => (
                                      <option key={v} value={v}>
                                        {t}
                                      </option>
                                    ))}
                                  </select>
                                </>
                              )}
                              <label className="unl">
                                <input type="checkbox" checked={r.limit === null} onChange={(e) => set(i.key, { limit: e.target.checked ? null : 1 })} /> No limit
                              </label>
                            </div>
                          )}
                          <button type="button" className="btn btn-gold btn-sm tv-ax-done" onClick={() => setOpen(null)}>
                            Done
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}

          <details className="tv-ax-always">
            <summary>
              <Icon name="checkCircle" size={15} /> Always included ({P.always.length}) — every account gets these, trial or not
            </summary>
            <ul>
              {P.always.map((a) => (
                <li key={a}>
                  <Icon name="check" size={13} />
                  {a}
                </li>
              ))}
            </ul>
          </details>
        </div>

        <aside className="tv-ax-sum">
          <h4>The {who1} trial at a glance</h4>
          <div className="big">
            <span className="ring" style={{ ["--p" as string]: `${items.length ? (onCount / items.length) * 100 : 0}%` }}>
              <b>{onCount}</b>
            </span>
            <div>
              <strong>
                of {items.length} features are free
              </strong>
              <span>
                {d.on ? `${d.days}-day trial · on` : `${d.days}-day trial · switched off`}
              </span>
            </div>
          </div>
          <div className="sec">With a limit</div>
          {limited.length ? (
            <ul>
              {limited.map((i) => {
                const r = rows[i.key];
                return (
                  <li key={i.key} className="y">
                    <Icon name="clock" size={13} />
                    <span>
                      <b>{i.title}</b> — {i.key in P.countable && r.limit !== null ? `up to ${countChip(i.key, r)}` : ""}
                      {i.key in P.countable && r.limit !== null && r.days !== null ? ", " : ""}
                      {r.days !== null ? `first ${r.days} day${r.days === 1 ? "" : "s"} only` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="none">No limits — every active feature works for the whole trial.</p>
          )}
          <div className="sec">Not included ({off.length})</div>
          {off.length ? (
            <ul>
              {off.map((i) => (
                <li key={i.key} className="n">
                  <Icon name="lock" size={13} />
                  <span>{i.title}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="none">Everything is included.</p>
          )}
        </aside>
      </div>

      {(dirty || msg) && (
        <div className={`tv-ax-save${dirty ? " dirty" : ""}`}>
          {msg?.error ? <span className="admin-form-msg error">{msg.error}</span> : msg?.success && !dirty ? <span className="admin-form-msg success">{msg.success}</span> : <span className="tv-ax-dot">You changed the {P.label} trial</span>}
          <span className="tv-ax-sp" />
          {dirty && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setDrafts((p) => ({ ...p, [P.id]: saved[P.id] }));
                  setMsg(undefined);
                }}
                disabled={pending}
              >
                Undo
              </button>
              <button type="button" className="btn btn-gold" onClick={save} disabled={pending}>
                {pending ? "Saving…" : "Save changes"}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
