import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { Icon, type IconName } from "@/components/icons/Icon";
import { LeavingList } from "@/components/loyalty/LeavingList";
import { getCouponStats, getCoupons, getMembers, getProgram, getRecentActivity, getRewards, nowMs } from "@/lib/loyalty/data";
import { LOYALTY_BASE, aed, leaving, tierOf } from "@/lib/loyalty/types";

const DAY = 86400000;
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const ICON: Record<string, IconName> = { coupon: "agreement", points: "coin", reward: "loyalty", stamp: "star" };

// Loyalty & Coupons → Dashboard.
export default async function LoyaltyDashboardPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const [program, rewards, members, coupons, stats, recent, role, agency, { count: programRow }] = await Promise.all([
    getProgram(profile.id),
    getRewards(profile.id),
    getMembers(profile.id),
    getCoupons(profile.id),
    getCouponStats(profile.id),
    getRecentActivity(profile.id),
    currentWorkspaceRole(),
    isAgencyPortal(),
    supabase.from("loyalty_programs").select("brand_id", { count: "exact", head: true }).eq("brand_id", profile.id),
  ]);
  const href = (p: string) => (agency ? toAgencyPath(p) : p);
  const now = nowMs();
  const canEdit = role !== "viewer";

  const active = members.filter((m) => m.last_visit_at && now - new Date(m.last_visit_at).getTime() <= 30 * DAY).length;
  const repeat = members.filter((m) => m.visits >= 2).length;
  const given = coupons.reduce((n, c) => n + (c.mode === "shared" ? c.total_limit : stats[c.id]?.codes ?? 0), 0);
  const used = coupons.reduce((n, c) => n + (stats[c.id]?.used ?? 0), 0);
  const outstanding = members.reduce((n, m) => n + m.points, 0);
  const pointValue = rewards.length ? Math.min(...rewards.map((r) => (r.cost || 0) / r.points).filter((v) => v > 0).concat([0.1])) : 0.1;

  const roi = coupons.map((c) => ({ c, ...(stats[c.id] ?? { codes: 0, used: 0, discount: 0, sales: 0 }) })).filter((r) => r.used > 0);
  const disc = roi.reduce((n, r) => n + r.discount, 0), sales = roi.reduce((n, r) => n + r.sales, 0), maxS = Math.max(1, ...roi.map((r) => r.sales));
  const withR = members.filter((m) => m.rewards_taken > 0), noR = members.filter((m) => !m.rewards_taken);
  const avgV = (l: typeof members) => (l.length ? l.reduce((n, m) => n + m.visits, 0) / l.length : 0);

  // Each step only counts members who also passed the step before.
  const s2 = members.filter((m) => m.visits >= 2), s3 = s2.filter((m) => m.visits >= 5), s4 = s3.filter((m) => m.rewards_taken > 0), s5 = s4.filter((m) => tierOf(program, m.lifetime_points).name !== program.tiers[0].name);
  const steps: [string, number][] = [
    ["Joined", members.length],
    ["Came back (2+ visits)", s2.length],
    ["Regulars (5+ visits)", s3.length],
    ["Took a reward", s4.length],
    [`Reached ${program.tiers[1].name} or higher`, s5.length],
  ];
  let worst = 1;
  steps.forEach(([, n], i) => {
    if (i && steps[i - 1][1] && n / steps[i - 1][1] < steps[worst][1] / Math.max(1, steps[worst - 1][1])) worst = i;
  });
  const away = leaving(members, now);

  const setup = [
    { done: !!programRow, label: "Set the earning rules", href: `${LOYALTY_BASE}/program` },
    { done: rewards.length > 0, label: "Add your first reward", href: `${LOYALTY_BASE}/program` },
    { done: coupons.length > 0, label: "Create a coupon", href: `${LOYALTY_BASE}/coupons` },
    { done: members.length > 0, label: "Add members (from the WiFi or at the counter)", href: `${LOYALTY_BASE}/members` },
  ];

  return (
    <div>
      <PageHeader title="Loyalty & Coupons" sub="Points, stamp card, rewards and coupons for your customers, and what they bring back." />

      {setup.some((s) => !s.done) && (
        <div className="card wf-start mb-16">
          <div style={{ flex: 1, minWidth: 260 }}>
            <h3>
              Get started · {setup.filter((s) => s.done).length} of {setup.length} done
            </h3>
            <div className="ly-meter" style={{ margin: "8px 0 10px", maxWidth: 360 }}>
              <i style={{ width: `${(setup.filter((s) => s.done).length / setup.length) * 100}%` }} />
            </div>
            <ol>
              {setup.map((s) => (
                <li key={s.label} style={s.done ? { textDecoration: "line-through", opacity: 0.6 } : undefined}>
                  {s.done ? s.label : <Link href={href(s.href)}>{s.label}</Link>}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}

      <div className="grid grid-4 mb-16">
        <MetricCard label="Members" value={members.length.toLocaleString("en-US")} icon="users" note={`${active} active in 30 days`} />
        <MetricCard label="Come back" value={`${pct(repeat, members.length)}%`} icon="refresh" note="2 or more visits" />
        <MetricCard label="Coupons used" value={`${used} / ${given}`} icon="agreement" note={`${pct(used, given)}% of those given`} />
        <MetricCard label="Points not used yet" value={outstanding.toLocaleString("en-US")} icon="coin" note={`About ${aed(Math.round(outstanding * pointValue))} in rewards`} />
      </div>

      <div className="card wf-card mb-16">
        <div className="wf-card-h">
          <div>
            <h3>Is it paying off?</h3>
            <p>The discount you gave with coupons, and what those customers spent on the same bills</p>
          </div>
        </div>
        {roi.length === 0 ? (
          <div className="wf-empty">Once coupons are used at the counter, you&apos;ll see here what they brought in.</div>
        ) : (
          <>
            <div className="ly-roi-top">
              <div>
                <small>Discount given</small>
                <b className="num">{aed(Math.round(disc))}</b>
              </div>
              <div>
                <small>Sales on those bills</small>
                <b className="num">{aed(Math.round(sales))}</b>
              </div>
              <div>
                <small>Every AED 1 of discount brought</small>
                <b className="num">AED {disc ? (sales / disc).toFixed(1) : "0"}</b>
              </div>
            </div>
            <div className="wf-table">
              <div className="wf-tr head t-roi">
                <span>Coupon</span>
                <span>Discount vs sales</span>
                <span style={{ textAlign: "right" }}>Return</span>
              </div>
              {roi.map((r) => {
                const x = r.discount ? r.sales / r.discount : 0;
                return (
                  <div className="wf-tr t-roi" key={r.c.id}>
                    <span className="wf-who">
                      <span className="wf-tile">
                        <Icon name="agreement" size={15} />
                      </span>
                      <span>
                        <b>{r.c.name}</b>
                        <small>{r.used} used</small>
                      </span>
                    </span>
                    <span className="ly-dual">
                      <div className="g">
                        <i style={{ width: `${Math.max(2, (r.discount / maxS) * 70)}%` }} />
                        {aed(Math.round(r.discount))} discount
                      </div>
                      <div className="s">
                        <i style={{ width: `${(r.sales / maxS) * 70}%` }} />
                        {aed(Math.round(r.sales))} sales
                      </div>
                    </span>
                    <span className={`ly-x ${x >= 4 ? "good" : "meh"}`}>{x.toFixed(1)}×</span>
                  </div>
                );
              })}
            </div>
          </>
        )}
        {withR.length > 0 && noR.length > 0 && (
          <p className="wf-note">
            Rewards: {withR.length} member{withR.length === 1 ? "" : "s"} took a reward. They visit {avgV(noR) ? (avgV(withR) / avgV(noR)).toFixed(1) : "–"}× as often as members who haven&apos;t taken one yet.
          </p>
        )}
      </div>

      <div className="ly-grid2 even mb-16">
        <div className="card wf-card">
          <div className="wf-card-h">
            <div>
              <h3>Member journey</h3>
              <p>How far members get, and where they stop</p>
            </div>
          </div>
          {members.length === 0 ? (
            <div className="wf-empty">No members yet.</div>
          ) : (
            <div className="ly-funnel">
              {steps.map(([l, n], i) => {
                const p = i && steps[i - 1][1] ? Math.round((n / steps[i - 1][1]) * 100) : null;
                return (
                  <div className="ly-fs" key={l}>
                    <span>{l}</span>
                    <span className="bar">
                      <i style={{ width: `${Math.max(8, (n / Math.max(1, steps[0][1])) * 100)}%` }}>{n}</i>
                    </span>
                    <em className={p !== null && p < 50 ? "drop" : ""}>{p !== null ? `${p}%` : ""}</em>
                  </div>
                );
              })}
              <p className="wf-note">
                The % is how many moved on from the step above. Biggest drop: <b>{steps[worst][0]}</b>.
              </p>
            </div>
          )}
        </div>
        <LeavingList rows={away.map((m) => ({ id: m.id, name: m.name || `+${m.mobile.slice(-4)}`, gap: m.gap, away: m.away, sent: !!m.comeback_sent_at }))} canEdit={canEdit} />
      </div>

      <div className="card wf-card">
        <div className="wf-card-h">
          <div>
            <h3>Latest at the counter</h3>
            <p>Coupons, points and rewards your staff handled</p>
          </div>
          <Link href={href(`${LOYALTY_BASE}/counter`)} className="btn btn-secondary btn-sm">
            <Icon name="qr" size={13} /> Open counter
          </Link>
        </div>
        <div className="wf-list">
          {recent.length === 0 && <div className="wf-empty">Nothing yet. Staff use the counter screen to check codes and add points.</div>}
          {recent.map((r) => (
            <div className="wf-row" key={r.id}>
              <span className="wf-tile">
                <Icon name={ICON[r.kind]} size={15} />
              </span>
              <span className="wf-row-main">
                <b>{r.what}</b>
                <small>
                  {[r.detail, new Date(r.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })].filter(Boolean).join(" · ")}
                </small>
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
