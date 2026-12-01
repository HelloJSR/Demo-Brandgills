"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { EmptyState } from "@/components/ui/EmptyState";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { adjustPoints, importWifiGuests, memberCodes, memberLedger } from "@/lib/actions/loyalty";
import { initials, maskMobile, nextTier, stampsOn, tierOf, type LedgerRow, type LoyaltyProgram, type Member, type Reward } from "@/lib/loyalty/types";
import { TierBadge } from "@/components/loyalty/Parts";
import { useFlash } from "@/components/wifi/useFlash";

const PAGE = 50;
const KIND: Record<string, string> = { signup: "Joined", purchase: "Purchase", visit: "Visit bonus", birthday: "Birthday bonus", reward: "Reward", stamp: "Stamp", stamp_reward: "Stamp card reward", adjust: "Changed by staff", expire: "Points expired" };

export function MembersBoard({ members, program, rewards, stores, canEdit }: { members: Member[]; program: LoyaltyProgram; rewards: Reward[]; stores: { id: string; name: string }[]; canEdit: boolean }) {
  const router = useRouter();
  const [flash, flashEl] = useFlash();
  const [q, setQ] = useState("");
  const [tier, setTier] = useState("all");
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<Member | null>(null);
  const [ledger, setLedger] = useState<LedgerRow[] | null>(null);
  const [codes, setCodes] = useState<{ code: string; coupon: string; state: string }[] | null>(null);
  const [adj, setAdj] = useState({ n: "", why: "" });
  const [busy, start] = useTransition();
  const store = useMemo(() => new Map(stores.map((s) => [s.id, s.name])), [stores]);
  const tIndex = (m: Member) => program.tiers.findIndex((t) => t.name === tierOf(program, m.lifetime_points).name);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase(), d = s.replace(/\D/g, "");
    return members.filter((m) => (tier === "all" || tierOf(program, m.lifetime_points).name === tier) && (!s || (m.name ?? "").toLowerCase().includes(s) || (d.length >= 3 && m.mobile.includes(d))));
  }, [members, q, tier, program]);

  const openMember = (m: Member) => {
    setOpen(m);
    setLedger(null);
    setCodes(null);
    setAdj({ n: "", why: "" });
    memberLedger(m.id).then(setLedger, () => setLedger([]));
    memberCodes(m.id).then(setCodes, () => setCodes([]));
  };
  const [now] = useState(() => Date.now());
  const days = (iso: string | null) => (iso ? Math.max(0, Math.round((now - new Date(iso).getTime()) / 86400000)) : null);

  const importBtn = canEdit && (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      disabled={busy}
      onClick={() =>
        start(async () => {
          const r = await importWifiGuests();
          if (r.ok) {
            flash(r.message ?? "Done");
            router.refresh();
          } else flash(r.error, "bad");
        })
      }
    >
      <Icon name="wifi" size={13} /> Add WiFi guests
    </button>
  );

  if (members.length === 0) {
    return (
      <>
        <EmptyState icon="users" title="No members yet" desc="Guests who log in to your store WiFi become members by themselves once your program is saved. Staff can also add them at the counter." action={importBtn || undefined} />
        {flashEl}
      </>
    );
  }

  return (
    <div className="table-wrap">
      <div className="wf-toolbar">
        <label className="wf-search">
          <Icon name="search" size={15} />
          <input type="text" value={q} onChange={(e) => (setQ(e.target.value), setShown(PAGE))} placeholder="Name or mobile" aria-label="Search members" />
        </label>
        <div className="pill-tabs">
          {["all", ...program.tiers.map((t) => t.name)].map((t) => (
            <button type="button" key={t} className={`pill-tab${tier === t ? " active" : ""}`} onClick={() => (setTier(t), setShown(PAGE))}>
              {t === "all" ? "All levels" : t}
            </button>
          ))}
        </div>
        <span className="wf-grow" />
        {importBtn}
        <ExportCsvButton
          filename="loyalty-members.csv"
          title="Loyalty members"
          headers={["Name", "Mobile", "Level", "Points", "Lifetime points", "Stamps", "Visits", "Spend (AED)", "Wallet card", "Joined", "Last visit"]}
          rows={list.map((m) => [m.name ?? "", `+${m.mobile}`, tierOf(program, m.lifetime_points).name, m.points, m.lifetime_points, m.stamps, m.visits, m.spend, m.wallet ?? "No", m.joined_at.slice(0, 10), m.last_visit_at?.slice(0, 10) ?? ""])}
        />
      </div>
      <div className="wf-table">
        <div className="wf-tr head t-members">
          <span>Member</span>
          <span>Mobile</span>
          <span>Level</span>
          <span>Points</span>
          <span>Visits</span>
          <span>Wallet card</span>
        </div>
        {list.slice(0, shown).map((m) => {
          const d = days(m.last_visit_at);
          return (
            <button type="button" className="wf-tr t-members" key={m.id} onClick={() => openMember(m)}>
              <span className="wf-who">
                <span className="wf-av">{initials(m.name)}</span>
                <span>
                  <b>{m.name || "No name"}</b>
                  <small>
                    {m.home_outlet_id ? `${store.get(m.home_outlet_id) ?? "Store"} · ` : ""}
                    {d === null ? "No visit yet" : d === 0 ? "Visited today" : `Last visit ${d} day${d === 1 ? "" : "s"} ago`}
                  </small>
                </span>
              </span>
              <span className="num">{maskMobile(m.mobile)}</span>
              <span>
                <TierBadge name={tierOf(program, m.lifetime_points).name} index={tIndex(m)} />
              </span>
              <span className="num ly-pts">{m.points}</span>
              <span className="num">{m.visits}</span>
              <span>{m.wallet === "apple" ? "Apple" : m.wallet === "google" ? "Google" : "Not saved"}</span>
            </button>
          );
        })}
        {list.length === 0 && <div className="wf-empty">No member matches.</div>}
      </div>
      <div className="wf-foot">
        <span>
          {Math.min(shown, list.length)} of {list.length} members
        </span>
        {shown < list.length && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShown((n) => n + PAGE)}>
            Show more
          </button>
        )}
      </div>

      {open && (
        <div className="wf-scrim" onClick={(e) => e.target === e.currentTarget && setOpen(null)}>
          <aside className="wf-drawer" aria-label={`${open.name ?? "Member"} details`}>
            <div className="wf-dr-h">
              <span className="wf-av lg">{initials(open.name)}</span>
              <div>
                <b>{open.name || "No name"}</b>
                <small>
                  +{open.mobile} · member since {new Date(open.joined_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                </small>
              </div>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setOpen(null)}>
                <Icon name="close" size={16} />
              </button>
            </div>
            <section>
              <h4>Points</h4>
              {(() => {
                const t = tierOf(program, open.lifetime_points), nt = nextTier(program, open.lifetime_points);
                return (
                  <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                    <b className="ly-pts" style={{ fontSize: 30 }}>
                      {open.points}
                    </b>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
                        <TierBadge name={t.name} index={tIndex(open)} />
                        <span className="text-muted">{nt ? `${nt.min - open.lifetime_points} to ${nt.name}` : "Top level"}</span>
                      </div>
                      <div className="ly-meter">
                        <i style={{ width: `${nt ? Math.min(100, ((open.lifetime_points - t.min) / (nt.min - t.min)) * 100) : 100}%` }} />
                      </div>
                    </div>
                  </div>
                );
              })()}
              <dl className="wf-kv" style={{ marginTop: 12 }}>
                <dt>Visits</dt>
                <dd>{open.visits}</dd>
                <dt>Spent</dt>
                <dd>AED {open.spend.toLocaleString("en-US")}</dd>
                {stampsOn(program) && (
                  <>
                    <dt>Stamps</dt>
                    <dd>
                      {open.stamps} / {program.stamps_need}
                    </dd>
                  </>
                )}
                <dt>Rewards taken</dt>
                <dd>{open.rewards_taken}</dd>
              </dl>
              {canEdit && (
                <>
                  <div className="wf-two" style={{ marginTop: 12 }}>
                    <input type="number" placeholder="Points, e.g. 50" value={adj.n} onChange={(e) => setAdj({ ...adj, n: e.target.value })} aria-label="Points" />
                    <input type="text" placeholder="Reason, e.g. Sorry for the wait" value={adj.why} maxLength={120} onChange={(e) => setAdj({ ...adj, why: e.target.value })} aria-label="Reason" />
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    {[1, -1].map((sign) => (
                      <button
                        type="button"
                        key={sign}
                        className="btn btn-secondary btn-sm"
                        disabled={busy}
                        onClick={() =>
                          start(async () => {
                            const r = await adjustPoints(open.id, sign * Math.abs(Number(adj.n) || 0), adj.why);
                            if (r.ok) {
                              flash(r.message ?? "Done");
                              const n = sign * Math.abs(Number(adj.n) || 0);
                              setOpen({ ...open, points: open.points + n, lifetime_points: open.lifetime_points + Math.max(0, n) });
                              setAdj({ n: "", why: "" });
                              memberLedger(open.id).then(setLedger);
                              router.refresh();
                            } else flash(r.error, "bad");
                          })
                        }
                      >
                        {sign > 0 ? "Add points" : "Remove points"}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </section>
            <section>
              <h4>Rewards they can get</h4>
              <div className="wf-list">
                {rewards.filter((r) => r.active).length === 0 && <small className="text-muted">No rewards set up yet.</small>}
                {rewards
                  .filter((r) => r.active)
                  .map((r) => (
                    <div className="wf-row" key={r.id}>
                      <span className="wf-row-main">
                        <b>{r.name}</b>
                        <small>{r.points} points</small>
                      </span>
                      {open.points >= r.points ? <span className="badge badge-success">Ready</span> : <span className="badge badge-neutral">{r.points - open.points} more</span>}
                    </div>
                  ))}
              </div>
            </section>
            <section>
              <h4>Coupon codes</h4>
              {codes === null ? (
                <small className="text-muted">Loading…</small>
              ) : codes.length === 0 ? (
                <small className="text-muted">No codes yet.</small>
              ) : (
                <div className="wf-list">
                  {codes.map((c) => (
                    <div className="wf-row" key={c.code}>
                      <span className="wf-row-main">
                        <b>{c.coupon}</b>
                        <small className="ly-mono">{c.code}</small>
                      </span>
                      <span className={`badge ${c.state === "Live" ? "badge-success" : "badge-neutral"}`}>{c.state === "Live" ? "Ready" : c.state}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
            <section>
              <h4>History</h4>
              {ledger === null ? (
                <small className="text-muted">Loading…</small>
              ) : ledger.length === 0 ? (
                <small className="text-muted">Nothing yet.</small>
              ) : (
                <ul className="wf-visits">
                  {ledger.map((l) => (
                    <li key={l.id}>
                      <span>
                        <b style={{ display: "block", fontWeight: 600 }}>
                          {KIND[l.kind] ?? l.kind}
                          {l.note ? `: ${l.note}` : ""}
                        </b>
                        <small className="text-muted">
                          {new Date(l.created_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                          {l.bill ? ` · AED ${Number(l.bill)}` : ""}
                          {l.outlet_id && store.get(l.outlet_id) ? ` · ${store.get(l.outlet_id)}` : ""}
                          {l.staff_name ? ` · ${l.staff_name}` : ""}
                        </small>
                      </span>
                      <span style={{ fontWeight: 700, color: l.points < 0 ? "var(--color-danger)" : l.points > 0 ? "var(--color-success)" : "var(--color-muted)" }}>
                        {l.points ? `${l.points > 0 ? "+" : ""}${l.points}` : l.stamps ? `${l.stamps > 0 ? "+" : ""}${l.stamps} stamp${Math.abs(l.stamps) === 1 ? "" : "s"}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>
        </div>
      )}
      {flashEl}
    </div>
  );
}
