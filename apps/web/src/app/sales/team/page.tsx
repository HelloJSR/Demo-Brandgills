import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { getSalesContext, isLive, monthStartIso, salesSummary, type SalesMemberNode } from "@/lib/sales-portal";
import { getPlatformSettings } from "@/lib/platform-settings";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { SectionCard, StatusBadge } from "@/components/admin/AdminUi";
import { ActionForm } from "@/components/admin/ActionForm";
import { requestTeamMember } from "@/lib/actions/sales";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate, initialsOf } from "@/lib/format";

type MemberStats = { revenue: number; sales: number; month: number; target: number | null };

// §4.22 "Sales Team Leaders — monitor team sales, targets, performance".
// Same sponsor tree as Admin → Sales → Team Tree, rooted at the viewer.
export default async function SalesTeamPage() {
  const me = await requireRole("sales");
  const supabase = await createClient();
  const [ctx, settings, { data: requests }] = await Promise.all([
    getSalesContext(me),
    getPlatformSettings(),
    supabase.from("sales_member_requests").select("id, full_name, email, status, created_at").eq("sponsor_id", me.id).order("created_at", { ascending: false }).limit(20),
  ]);
  const s = salesSummary(ctx);
  const money = (n: number) => fmtCurrencyLocalized(n, me.country);
  const monthStart = monthStartIso();

  const statsOf = (id: string): MemberStats => {
    const mine = ctx.teamSales.filter((x) => x.sales_id === id && isLive(x));
    return {
      revenue: mine.reduce((a, b) => a + Number(b.sale_amount), 0),
      sales: mine.length,
      month: mine.filter((x) => x.created_at >= monthStart).reduce((a, b) => a + Number(b.sale_amount), 0),
      target: ctx.teamTargets.get(id) ?? null,
    };
  };
  const kids = (id: string) => ctx.team.filter((m) => m.sponsorId === id);
  const levels = settings.sales.override_pcts.length;
  const teamRevenue = ctx.team.reduce((a, m) => a + statsOf(m.id).revenue, 0);
  const teamMonth = ctx.team.reduce((a, m) => a + statsOf(m.id).month, 0);

  return (
    <div>
      <PageHeader title="My Team" sub="Everyone who joined under your referral code, and theirs. You earn a team override on their sales for the first levels below you." />

      <div className="grid grid-4 mb-16">
        <MetricCard label="Team members" value={ctx.team.length} icon="sales" note={`${ctx.team.filter((m) => m.depth === 1).length} direct recruits`} />
        <MetricCard label="Team sales (all time)" value={money(teamRevenue)} icon="trendUp" />
        <MetricCard label="Team sales this month" value={money(teamMonth)} icon="calendar" />
        <MetricCard label="Your team overrides" value={money(s.teamEarned)} icon="dirham" note={levels ? `Paid on ${levels} level${levels === 1 ? "" : "s"}` : "No override levels set"} />
      </div>

      <SectionCard title="Team tree">
        <div className="team-tree-node sp-tree-me">
          <span className="avatar sz-28">{initialsOf(me.full_name || "Me")}</span>
          <div className="team-tree-text">
            <b className="pr-name">{me.full_name || "You"} (you)</b>
            <span className="text-xs text-muted">{me.referral_code ?? "code pending"}</span>
          </div>
        </div>
        {ctx.team.length === 0 ? (
          <div className="text-sm text-muted mt-12">No one in your team yet. Request a new member below — once an admin approves it they join under you.</div>
        ) : (
          <Tree nodes={kids(me.id)} kids={kids} statsOf={statsOf} money={money} levels={levels} />
        )}
      </SectionCard>

      <div className="adm-grid adm-grid-2-1 mt-16">
        <SectionCard title="Performance this month" flush>
          <table className="dtable">
            <thead>
              <tr>
                <th>Member</th>
                <th>Level</th>
                <th>This month</th>
                <th>Target</th>
                <th>All time</th>
              </tr>
            </thead>
            <tbody>
              {ctx.team.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-sm text-muted">
                    No team members yet.
                  </td>
                </tr>
              ) : (
                ctx.team.map((m) => {
                  const st = statsOf(m.id);
                  const pct = st.target ? Math.round((st.month / st.target) * 100) : null;
                  return (
                    <tr key={m.id}>
                      <td>
                        <b>{m.name}</b>
                        <div className="text-xs text-muted">Joined {fmtDate(m.joinedAt)}</div>
                      </td>
                      <td>L{m.depth}</td>
                      <td>{money(st.month)}</td>
                      <td>
                        {st.target ? (
                          <div className="sp-mini-target">
                            <span>
                              <i style={{ width: `${Math.min(100, pct ?? 0)}%` }} />
                            </span>
                            {pct}%
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        {money(st.revenue)} · {st.sales} sale{st.sales === 1 ? "" : "s"}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </SectionCard>

        <SectionCard title="Add someone to your team">
          <p className="text-xs text-muted mb-12">Sales accounts are created by the BrandGills admin. Send their details — once approved they get an invite and join under you.</p>
          <ActionForm action={requestTeamMember} submitLabel="Send request">
            <div className="field">
              <label htmlFor="full_name">Full name</label>
              <input id="full_name" name="full_name" required />
            </div>
            <div className="field">
              <label htmlFor="email">E-mail</label>
              <input id="email" name="email" type="email" required />
            </div>
            <div className="field">
              <label htmlFor="mobile">Mobile (optional)</label>
              <input id="mobile" name="mobile" />
            </div>
            <div className="field">
              <label htmlFor="note">Note for the admin (optional)</label>
              <textarea id="note" name="note" rows={2} />
            </div>
          </ActionForm>
          {(requests ?? []).length > 0 && (
            <ul className="sp-rules mt-12">
              {(requests ?? []).map((r) => (
                <li key={r.id}>
                  <span>
                    {r.full_name} · {fmtDate(r.created_at)}
                  </span>
                  <StatusBadge tone={r.status === "approved" ? "success" : r.status === "rejected" ? "danger" : "warning"}>{r.status}</StatusBadge>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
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
              <span className="avatar sz-28">{initialsOf(m.name)}</span>
              <div className="team-tree-text">
                <b className="pr-name">
                  {m.name} {m.depth <= levels ? <StatusBadge tone="gold">L{m.depth} · earns you</StatusBadge> : <StatusBadge tone="neutral">L{m.depth}</StatusBadge>}
                </b>
                <span className="text-xs text-muted">
                  {m.referralCode ?? "no code"} · {st.sales} sales · {money(st.revenue)}
                  {children.length ? ` · ${children.length} direct` : ""}
                  {m.status !== "active" ? ` · ${m.status}` : ""}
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
