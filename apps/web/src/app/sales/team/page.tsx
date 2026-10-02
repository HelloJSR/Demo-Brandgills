import { requireRole } from "@/lib/auth/require-role";
import { getSalesContext, isLive, monthStartIso, salesSummary, type SalesMemberNode } from "@/lib/sales-portal";
import { getPlatformSettings } from "@/lib/platform-settings";
import { Icon } from "@/components/icons/Icon";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { DataTable } from "@/components/ui/DataTable";
import { DetailList, DetailSection } from "@/components/ui/DrawerRow";
import { SectionCard, StatusBadge } from "@/components/admin/AdminUi";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";

type MemberStats = { revenue: number; sales: number; month: number; target: number | null; lastSale: string | null };

// §4.22 "Sales Team Leaders — monitor team sales, targets, performance".
// The team itself is managed by the admin; members only view it here.
export default async function SalesTeamPage() {
  const me = await requireRole("sales");
  const [ctx, settings] = await Promise.all([getSalesContext(me), getPlatformSettings()]);
  const s = salesSummary(ctx);
  const money = (n: number) => fmtCurrencyLocalized(n, me.country);
  const monthStart = monthStartIso();
  const levels = settings.sales.override_pcts.length;

  const statsOf = (id: string): MemberStats => {
    const mine = ctx.teamSales.filter((x) => x.sales_id === id && isLive(x));
    return {
      revenue: mine.reduce((a, b) => a + Number(b.sale_amount), 0),
      sales: mine.length,
      month: mine.filter((x) => x.created_at >= monthStart).reduce((a, b) => a + Number(b.sale_amount), 0),
      target: ctx.teamTargets.get(id) ?? null,
      lastSale: mine.map((x) => x.created_at).sort().at(-1) ?? null,
    };
  };
  const kids = (id: string) => ctx.team.filter((m) => m.sponsorId === id);
  const nameOf = (id: string | null) => (id === me.id ? `${me.full_name || "You"} (you)` : ctx.team.find((t) => t.id === id)?.name ?? "—");
  const teamRevenue = ctx.team.reduce((a, m) => a + statsOf(m.id).revenue, 0);
  const teamMonth = ctx.team.reduce((a, m) => a + statsOf(m.id).month, 0);
  const pctOf = (st: MemberStats) => (st.target ? Math.round((st.month / st.target) * 100) : null);

  return (
    <div>
      <PageHeader title="My Team" sub="Everyone placed under you by the admin, and their teams. You earn a team override on their sales for the first levels below you." />

      <div className="grid grid-4 mb-16">
        <MetricCard label="Team members" value={ctx.team.length} icon="sales" note={`${kids(me.id).length} direct`} />
        <MetricCard label="Team sales (all time)" value={money(teamRevenue)} icon="trendUp" />
        <MetricCard label="Team sales this month" value={money(teamMonth)} icon="calendar" />
        <MetricCard label="Your team overrides" value={money(s.teamEarned)} icon="dirham" note={levels ? `Earned on ${levels} level${levels === 1 ? "" : "s"}` : "No override levels set"} />
      </div>

      <SectionCard title="Team members" flush>
        <DataTable<SalesMemberNode>
          rows={ctx.team}
          emptyTitle="No team members yet"
          emptyDesc="Team members are added by the BrandGills admin. Once someone is placed under you, they show up here."
          columns={[
            {
              label: "Member",
              render: (m) => (
                <div className="sm-member">
                  <span className="sm-av"><Icon name="creators" size={18} /></span>
                  <div className="sm-id">
                    <b className="sm-name">{m.name}</b>
                    <small>Joined {fmtDate(m.joinedAt)}</small>
                  </div>
                </div>
              ),
            },
            { label: "Level", render: (m) => (m.depth <= levels ? <StatusBadge tone="gold">L{m.depth} · earns you</StatusBadge> : <StatusBadge tone="neutral">L{m.depth}</StatusBadge>) },
            { label: "Sponsor", render: (m) => nameOf(m.sponsorId) },
            { label: "Status", render: (m) => <StatusBadge tone={m.status === "active" ? "success" : "neutral"}>{m.status === "active" ? "Active" : "Inactive"}</StatusBadge> },
            { label: "This month", render: (m) => money(statsOf(m.id).month) },
            {
              label: "Target",
              render: (m) => {
                const st = statsOf(m.id);
                const p = pctOf(st);
                return st.target ? (
                  <div className="sp-mini-target">
                    <span>
                      <i style={{ width: `${Math.min(100, p ?? 0)}%` }} />
                    </span>
                    {p}%
                  </div>
                ) : (
                  "—"
                );
              },
            },
            { label: "All-time sales", render: (m) => `${money(statsOf(m.id).revenue)} · ${statsOf(m.id).sales}` },
          ]}
          drawer={(m) => {
            const st = statsOf(m.id);
            const p = pctOf(st);
            return {
              title: m.name,
              sub: (
                <>
                  <StatusBadge tone={m.status === "active" ? "success" : "neutral"}>{m.status === "active" ? "Active" : "Inactive"}</StatusBadge>
                  <span>Level {m.depth} under you</span>
                </>
              ),
              body: (
                <>
                  <DetailSection title="Member">
                    <DetailList
                      items={[
                        { label: "Referral code", value: m.referralCode ?? "—" },
                        { label: "Sponsor", value: nameOf(m.sponsorId) },
                        { label: "Their direct recruits", value: String(kids(m.id).length) },
                        { label: "Joined", value: fmtDate(m.joinedAt) },
                        { label: "Earns you an override", value: m.depth <= levels ? `Yes — ${settings.sales.override_pcts[m.depth - 1]}% of each sale` : "No (below your override levels)" },
                      ]}
                    />
                  </DetailSection>
                  <DetailSection title="Performance">
                    <DetailList
                      items={[
                        { label: "Sales this month", value: money(st.month) },
                        { label: "Monthly target", value: st.target ? `${money(st.target)} (${p}% reached)` : "Not set" },
                        { label: "All-time sales", value: `${money(st.revenue)} · ${st.sales} sale${st.sales === 1 ? "" : "s"}` },
                        { label: "Last sale", value: st.lastSale ? fmtDate(st.lastSale) : "No sales yet" },
                      ]}
                    />
                  </DetailSection>
                </>
              ),
            };
          }}
        />
      </SectionCard>

      <SectionCard title="Team tree">
        <div className="team-tree-node sp-tree-me">
          <span className="avatar sz-28"><Icon name="creators" size={13} /></span>
          <div className="team-tree-text">
            <b className="pr-name">{me.full_name || "You"} (you)</b>
            <span className="text-xs text-muted">{me.referral_code ?? "code pending"}</span>
          </div>
        </div>
        {ctx.team.length === 0 ? (
          <div className="text-sm text-muted mt-12">No one in your team yet — the admin places new members under you.</div>
        ) : (
          <Tree nodes={kids(me.id)} kids={kids} statsOf={statsOf} money={money} levels={levels} />
        )}
      </SectionCard>
    </div>
  );
}

function Tree({
  nodes,
  kids,
  statsOf,
  money,
  levels,
}: {
  nodes: SalesMemberNode[];
  kids: (id: string) => SalesMemberNode[];
  statsOf: (id: string) => MemberStats;
  money: (n: number) => string;
  levels: number;
}) {
  if (nodes.length === 0) return null;
  return (
    <ul className="team-tree">
      {nodes.map((m) => {
        const st = statsOf(m.id);
        const children = kids(m.id);
        return (
          <li key={m.id}>
            <div className="team-tree-node">
              <span className="avatar sz-28"><Icon name="creators" size={13} /></span>
              <div className="team-tree-text">
                <b className="pr-name">
                  {m.name} {m.depth <= levels ? <StatusBadge tone="gold">L{m.depth} · earns you</StatusBadge> : <StatusBadge tone="neutral">L{m.depth}</StatusBadge>}
                </b>
                <span className="text-xs text-muted">
                  {m.referralCode ?? "no code"} · {st.sales} sales · {money(st.revenue)}
                  {children.length ? ` · ${children.length} direct` : ""}
                  {m.status !== "active" ? " · inactive" : ""}
                </span>
              </div>
            </div>
            <Tree nodes={children} kids={kids} statsOf={statsOf} money={money} levels={levels} />
          </li>
        );
      })}
    </ul>
  );
}
