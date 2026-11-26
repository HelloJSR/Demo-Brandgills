import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { getAdminDashboardData } from "@/lib/admin/dashboard-data";
import { getLocationScope } from "@/lib/admin/location";
import { ACCOUNT_STATUS_LABEL, ACCOUNT_STATUS_TONE, dateRange, displayName, getAdminPendingCounts, getProfilesMap, humanize } from "@/lib/admin/data";
import { DateRangeFilter } from "@/components/admin/DateRangeFilter";
import { getIntegrations, integrationSummary } from "@/lib/admin/integrations";
import { StatusBadge } from "@/components/admin/AdminUi";
import { AreaChart, Donut, Sparkline } from "@/components/admin/AdminCharts";
import { Icon, type IconName } from "@/components/icons/Icon";
import { ROLE_LABEL } from "@/lib/nav-config";
import { fmtDate, fmtRelativeTime, initialsOf, nowMs } from "@/lib/format";
import { getAdminMoney } from "@/lib/admin/money";

const ROLE_COLORS: Record<string, string> = {
  creator: "var(--rc-creator, #d9a856)",
  brand: "var(--rc-brand, #f2f2ef)",
  agency: "var(--rc-agency, #b9bbc0)",
  sales: "var(--rc-sales, #8e9096)",
  admin: "var(--rc-admin, #6b6d73)",
  other: "var(--rc-other, #4a4c52)",
};

function pctChange(now: number, before: number): { label: string; up: boolean } | null {
  if (before === 0) return now > 0 ? { label: "New", up: true } : null;
  const pct = Math.round(((now - before) / before) * 100);
  return { label: `${pct > 0 ? "+" : ""}${pct}%`, up: pct >= 0 };
}

export default async function AdminDashboardPage({ searchParams }: { searchParams: Promise<{ denied?: string; from?: string; to?: string; range?: string }> }) {
  const { fmtAdmin, moneyIcon } = await getAdminMoney();
  const { denied, from, to, range } = await searchParams;
  const { fromIso, toIso } = dateRange(from, to);
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const geo = await getLocationScope();
  // Recent activity: only actions on people from the picked location.
  let auditQuery = supabase.from("admin_audit_log").select("id, admin_id, action, target_user_id, created_at").order("created_at", { ascending: false }).limit(6);
  if (geo.country || geo.ids) {
    let inPlace = supabase.from("profiles").select("id").limit(1000);
    if (geo.country) inPlace = inPlace.eq("country", geo.country);
    if (geo.ids) inPlace = inPlace.in("id", geo.ids);
    const ids = ((await inPlace).data ?? []).map((r) => r.id as string);
    auditQuery = auditQuery.in("target_user_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  }
  const [data, pending, { data: auditRows }] = await Promise.all([getAdminDashboardData({ fromIso, toIso }, geo), getAdminPendingCounts(), auditQuery]);
  const audit = (auditRows ?? []) as { id: string; admin_id: string; action: string; target_user_id: string | null; created_at: string }[];
  const people = await getProfilesMap(audit.flatMap((a) => [a.admin_id, a.target_user_id]));
  const integrations = getIntegrations();
  const health = integrationSummary(integrations);

  const tasks: { label: string; count: number; href: string; icon: IconName }[] = [
    { label: "Accounts awaiting approval", count: pending.approvals, href: "/admin/approvals", icon: "checkCircle" },
    { label: "Creator verifications", count: pending.verifications, href: "/admin/verifications", icon: "shield" },
    { label: "Payout requests", count: pending.withdrawals, href: "/admin/withdrawals", icon: "wallet" },
    { label: "Support tickets awaiting reply", count: pending.openTickets, href: "/admin/support", icon: "chat" },
    { label: "On-site sales to review", count: pending.onsiteReviews, href: "/admin/sales/referrals?src=onsite&status=pending", icon: "coin" },
    { label: "Agreements awaiting signature", count: data.attention.unsignedAgreements, href: "/admin/agreements?status=pending_signature", icon: "agreement" },
    { label: "Overdue deliverables", count: data.attention.overdueDeliverables, href: "/admin/deliverables?overdue=1", icon: "clock" },
  ];
  const openTasks = tasks.reduce((s, t) => s + t.count, 0);

  const signups14 = data.signupsByDay.reduce((s, d) => s + d.count, 0);
  const signupTrend = pctChange(signups14, data.signupsPrev);
  const periodWord = data.period.ranged ? "in this period" : "in the last 14 days";
  const firstName = (profile.full_name || "Admin").split(" ")[0];
  const today = fmtDate(new Date(nowMs()));

  // Plain, rule-based read-outs of the numbers above (not generated text).
  const insights: { icon: IconName; tone: string; text: string }[] = [];
  if (signupTrend) {
    insights.push({
      icon: signupTrend.up ? "trendUp" : "trendDown",
      tone: signupTrend.up ? "success" : "danger",
      text: `${signups14} sign-ups ${periodWord} (${signupTrend.label} vs the period before).`,
    });
  } else {
    insights.push({ icon: "users", tone: "neutral", text: `No sign-ups ${periodWord} — share referral links to get started.` });
  }
  insights.push(
    openTasks > 0
      ? { icon: "flag", tone: "warning", text: `${openTasks} item${openTasks === 1 ? "" : "s"} waiting on the admin team across ${tasks.filter((t) => t.count > 0).length} queues.` }
      : { icon: "checkCircle", tone: "success", text: "Every review queue is clear." },
  );
  if (data.finance.commission > 0) {
    insights.push({ icon: moneyIcon, tone: "gold", text: `${fmtAdmin(data.finance.commission)} earned in platform fees on ${fmtAdmin(data.finance.payoutsReleased)} of creator payouts.` });
  }
  if (health.pending.length > 0) {
    insights.push({
      icon: "warning",
      tone: "warning",
      text: `${health.pending.map((i) => i.name.split(" (")[0].split(" — ")[0]).join(", ")} not connected yet.`,
    });
  }

  const roles = data.users.byRole;
  const totalUsers = data.users.total;
  const share = (n: number) => (totalUsers ? Math.round((n / totalUsers) * 100) : 0);
  const brandSide = (roles.brand ?? 0) + (roles.agency ?? 0);
  // The cards below always add up to Total Users: Creators + Brands & Agencies + Sales Team + Admins (+ Other, if any).
  const peopleCards: { label: string; value: number; icon: IconName; tone: string; href: string; note: string; spark?: number[]; trend?: { label: string; up: boolean } | null }[] = [
    { label: "Total Users", value: totalUsers, icon: "users", tone: "gold", href: "/admin/users", note: data.period.ranged ? "Joined in this period" : `+${data.users.newInPeriod} in 30 days`, spark: data.signupsByDay.map((d) => d.count), trend: signupTrend },
    { label: "Creators", value: roles.creator ?? 0, icon: "creators", tone: "violet", href: "/admin/users/creators", note: `${share(roles.creator ?? 0)}% of all users` },
    { label: "Brands & Agencies", value: brandSide, icon: "building", tone: "blue", href: "/admin/users/brands", note: `${roles.brand ?? 0} brands · ${roles.agency ?? 0} agencies` },
    { label: "Sales Team", value: roles.sales ?? 0, icon: "sales", tone: "green", href: "/admin/users/sales", note: `${share(roles.sales ?? 0)}% of all users` },
    { label: "Admins & Staff", value: (roles.admin ?? 0) + (roles.other ?? 0), icon: "shield", tone: "slate", href: "/admin/team", note: `${share((roles.admin ?? 0) + (roles.other ?? 0))}% of all users` },
  ];

  const kpis = [
    { label: "Live Campaigns", value: data.campaigns.live.toLocaleString("en-IN"), icon: "campaigns" as IconName, note: `${data.campaigns.total} total · ${data.campaigns.completed} completed` },
    { label: "Active Collaborations", value: data.collaborations.active.toLocaleString("en-IN"), icon: "collab" as IconName, note: `${data.collaborations.completed} completed` },
    { label: "Platform Revenue", value: fmtAdmin(data.finance.commission), icon: moneyIcon as IconName, note: "Fees, credit packs and memberships" },
    { label: data.memberships.sold ? "Memberships Sold" : "Active Memberships", value: data.memberships.count.toLocaleString("en-IN"), icon: "loyalty" as IconName, note: data.memberships.sold ? "Bought in this period" : "Plans running right now" },
  ];

  const stats = [
    { label: "Completed GMV", value: fmtAdmin(data.collaborations.gmv), icon: "trendUp" as IconName },
    { label: "Secured Deposits", value: fmtAdmin(data.finance.escrowDeposits), icon: "lock" as IconName },
    { label: "Paid to Creators", value: fmtAdmin(data.finance.payoutsReleased), icon: "wallet" as IconName },
    { label: data.period.ranged ? "AI Generations" : "AI Generations (30d)", value: data.ai.calls.toLocaleString("en-IN"), icon: "ai" as IconName },
  ];

  return (
    <div className="adm-dash">
      {denied && <div className="auth-error adm-denied">That section isn&apos;t part of your admin role. Ask a super admin if you need access.</div>}
      <section className="adm-hero">
        <div className="adm-hero-main">
          <div className="adm-hero-eyebrow">
            <span className="adm-live-dot" /> Platform overview · {data.period.ranged ? data.period.label : today}
          </div>
          <h2>Welcome back, {firstName}</h2>
          <p>
            {openTasks > 0 ? (
              <>
                <b>{openTasks}</b> item{openTasks === 1 ? " needs" : "s need"} your review today
              </>
            ) : (
              <>All review queues are clear</>
            )}
            {" · "}
            <b>{data.users.newInPeriod}</b> new user{data.users.newInPeriod === 1 ? "" : "s"} {data.period.ranged ? "in this period" : "this month"}
          </p>
        </div>
        <div className="adm-hero-actions">
          {/* One date range for the whole dashboard. */}
          <form method="get" action="/admin/dashboard" className="adm-hero-date">
            <DateRangeFilter key={`${from ?? ""}|${to ?? ""}|${range ?? ""}`} from={from} to={to} range={range} />
          </form>
          <Link href="/admin/reports" className="btn btn-secondary">
            <Icon name="reports" size={15} /> Reports
          </Link>
          <Link href="/admin/announcements" className="btn btn-gold">
            <Icon name="marketing" size={15} /> New Announcement
          </Link>
        </div>
      </section>


      <div className="adm-people">
        {peopleCards.map((p, i) => (
          <Link href={p.href} className={`adm-person tone-${p.tone}${i === 0 ? " is-total" : ""}`} key={p.label}>
            <div className="adm-person-top">
              <span className="adm-person-ic">
                <Icon name={p.icon} size={17} />
              </span>
              <span className="adm-person-label">{p.label}</span>
              {p.trend && (
                <span className={`adm-trend ${p.trend.up ? "up" : "down"}`}>
                  <Icon name={p.trend.up ? "trendUp" : "trendDown"} size={11} />
                  {p.trend.label}
                </span>
              )}
            </div>
            <div className="adm-person-value">{p.value.toLocaleString("en-IN")}</div>
            <div className="adm-person-foot">
              <span>{p.note}</span>
              {p.spark && <Sparkline values={p.spark} id={`ppl${i}`} />}
            </div>
            {i > 0 && (
              <div className="adm-person-bar" aria-hidden>
                <i style={{ width: `${share(p.value)}%` }} />
              </div>
            )}
          </Link>
        ))}
      </div>
      <p className="adm-people-sum">
        {peopleCards
          .slice(1)
          .map((p) => `${p.value.toLocaleString("en-IN")} ${p.label.toLowerCase()}`)
          .join(" + ")}{" "}
        = <b>{totalUsers.toLocaleString("en-IN")}</b> total users
      </p>

      <div className="adm-kpis">
        {kpis.map((k) => (
          <div className="adm-kpi" key={k.label}>
            <div className="adm-kpi-top">
              <span className="adm-kpi-icon">
                <Icon name={k.icon} size={16} />
              </span>
              <span className="adm-kpi-label">{k.label}</span>
            </div>
            <div className="adm-kpi-value">{k.value}</div>
            <div className="adm-kpi-foot">
              <span>{k.note}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="adm-stat-strip adm-stat-strip-4">
        {stats.map((s) => (
          <div className="adm-stat" key={s.label}>
            <span className="adm-stat-icon">
              <Icon name={s.icon} size={14} />
            </span>
            <div>
              <span>{s.label}</span>
              <b>{s.value}</b>
            </div>
          </div>
        ))}
      </div>

      <div className="adm-grid adm-grid-2-1">
        <div className="adm-panel">
          <div className="adm-panel-head">
            <div>
              <h3>User growth</h3>
              <p>{data.signupGrain === "day" ? "Daily" : data.signupGrain === "week" ? "Weekly" : "Monthly"} sign-ups · {data.period.ranged ? data.period.label : "last 14 days"}</p>
            </div>
            <div className="adm-panel-kpi">
              <b>{signups14}</b>
              {signupTrend && <span className={`adm-trend ${signupTrend.up ? "up" : "down"}`}>{signupTrend.label}</span>}
            </div>
          </div>
          <AreaChart data={data.signupsByDay} label="Sign-ups over time" />
        </div>

        <div className="adm-panel">
          <div className="adm-panel-head">
            <div>
              <h3>Users by role</h3>
              <p>{data.period.ranged ? "Accounts that joined in this period" : "All accounts on the platform"}</p>
            </div>
            <Link href="/admin/users" className="adm-link">
              Manage <Icon name="chevronRight" size={12} />
            </Link>
          </div>
          <Donut
            centerLabel="users"
            segments={Object.entries(data.users.byRole).map(([role, n]) => ({
              label: ROLE_LABEL[role as keyof typeof ROLE_LABEL] ?? role,
              value: n,
              color: ROLE_COLORS[role] ?? "var(--color-muted)",
            }))}
          />
        </div>
      </div>

      <div className="adm-grid adm-grid-3">
        <div className="adm-panel">
          <div className="adm-panel-head">
            <div>
              <h3>Needs attention</h3>
              <p>{openTasks > 0 ? `${openTasks} open items` : "Nothing pending"}</p>
            </div>
          </div>
          <div className="adm-queue">
            {tasks.map((t) => (
              <Link href={t.href} className={`adm-queue-row${t.count > 0 ? " hot" : ""}`} key={t.label}>
                <span className="adm-queue-icon">
                  <Icon name={t.icon} size={14} />
                </span>
                <span className="adm-queue-label">{t.label}</span>
                <span className="adm-queue-count">{t.count}</span>
                <Icon name="chevronRight" size={12} />
              </Link>
            ))}
          </div>
        </div>

        <div className="adm-panel adm-insights">
          <div className="adm-panel-head">
            <div>
              <h3>
                <span className="adm-ai-chip">
                  <Icon name="ai" size={12} />
                </span>
                Platform insights
              </h3>
              <p>What changed, at a glance</p>
            </div>
          </div>
          <ul className="adm-insight-list">
            {insights.map((ins, i) => (
              <li key={i}>
                <span className={`adm-insight-icon tone-${ins.tone}`}>
                  <Icon name={ins.icon} size={13} />
                </span>
                <span>{ins.text}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="adm-panel">
          <div className="adm-panel-head">
            <div>
              <h3>System health</h3>
              <p>
                {health.connected} of {health.total} core services connected
              </p>
            </div>
            <Link href="/admin/settings#integrations" className="adm-link">
              Details <Icon name="chevronRight" size={12} />
            </Link>
          </div>
          <div className="adm-health-bar">
            <span style={{ width: `${(health.connected / Math.max(1, health.total)) * 100}%` }} />
          </div>
          <ul className="adm-health-list">
            {integrations
              .filter((i) => i.core)
              .map((i) => (
                <li key={i.key} title={i.ok ? "Connected" : i.impact}>
                  <span className="adm-health-icon">
                    <Icon name={i.icon} size={13} />
                  </span>
                  <span className="adm-health-name">{i.name.split(" (")[0].split(" — ")[0]}</span>
                  <span className={`adm-health-state ${i.ok ? "ok" : "off"}`}>{i.ok ? "Live" : "Not connected"}</span>
                </li>
              ))}
          </ul>
        </div>
      </div>

      <div className="adm-grid adm-grid-3-2">
        <div className="adm-panel">
          <div className="adm-panel-head">
            <div>
              <h3>Recent sign-ups</h3>
              <p>Newest accounts first</p>
            </div>
            <Link href="/admin/users" className="adm-link">
              All users <Icon name="chevronRight" size={12} />
            </Link>
          </div>
          {data.recentSignups.length === 0 ? (
            <div className="adm-empty">No users yet.</div>
          ) : (
            <div className="adm-people">
              {data.recentSignups.map((u) => (
                <Link href={`/admin/users/${u.id}`} className="adm-person" key={u.id}>
                  <span className={`adm-avatar role-${u.account_type}`}>{initialsOf(displayName(u))}</span>
                  <span className="adm-person-main">
                    <b>{displayName(u)}</b>
                    <span>
                      {ROLE_LABEL[u.account_type]} · {fmtRelativeTime(u.created_at)}
                    </span>
                  </span>
                  <StatusBadge tone={ACCOUNT_STATUS_TONE[u.status]}>{ACCOUNT_STATUS_LABEL[u.status]}</StatusBadge>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="adm-panel">
          <div className="adm-panel-head">
            <div>
              <h3>Admin activity</h3>
              <p>Latest actions by the team</p>
            </div>
            <Link href="/admin/audit" className="adm-link">
              Audit log <Icon name="chevronRight" size={12} />
            </Link>
          </div>
          {audit.length === 0 ? (
            <div className="adm-empty">No admin actions recorded yet.</div>
          ) : (
            <ol className="adm-timeline">
              {audit.map((a) => (
                <li key={a.id}>
                  <span className="adm-timeline-dot" />
                  <div>
                    <b>{humanize(a.action.replace(".", " "))}</b>
                    <span>
                      {displayName(people.get(a.admin_id))}
                      {a.target_user_id ? ` → ${displayName(people.get(a.target_user_id))}` : ""} · {fmtRelativeTime(a.created_at)}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
