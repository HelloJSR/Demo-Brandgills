import Link from "next/link";
import { requireRole } from "@/lib/auth/require-role";
import { NETWORK_DEPTH, commissionStatusLabel, getSalesContext, inSalesLocation, scopeSalesContext, type ReferredCustomer, type SalesMemberNode } from "@/lib/sales-portal";
import { getSalesLocation } from "@/lib/admin/location";
import { getLeads, LEAD_STATUS_META, type SalesLead } from "@/lib/sales-leads";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { DetailList, DetailSection } from "@/components/ui/DrawerRow";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { Icon } from "@/components/icons/Icon";
import type { ReactNode } from "react";
import { PAGE_SIZE, pageFrom, dateRange } from "@/lib/admin/data";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate, initialsOf } from "@/lib/format";
import "../../sales-customers.css";
import type { ReferralSale } from "@brandgills/shared";

type View = "all" | "direct" | "network";
type Search = { q?: string; type?: string; stage?: string; payment?: string; from?: string; to?: string; range?: string; page?: string; view?: string };

const VIEWS: { key: View; label: string; sub: string }[] = [
  { key: "all", label: "All accounts", sub: "Direct and network" },
  { key: "direct", label: "My Sales", sub: "Sourced by you" },
  { key: "network", label: "Team Sales", sub: `Sourced by your team · ${NETWORK_DEPTH} levels` },
];

const levelLabel = (n: number) => `Level ${n}`;

// The member's client portfolio: accounts they sourced through their own
// referral link (direct), and accounts their team sourced two levels down
// (network), which earn them a team override when they buy.
export default async function SalesCustomersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const me = await requireRole("sales");
  const fullCtx = await getSalesContext(me);
  const loc = await getSalesLocation();
  const ctx = scopeSalesContext(fullCtx, loc);
  // Leads the member saved in My Leads that match one of these clients (a client who bought turns the lead Paid).
  const { leads, matches: leadMatches, byCustomer: leadOf } = await getLeads(me.id, new Map(fullCtx.customers.map((c) => [c.id, c.purchases])));
  // Leads marked Paid that aren't linked to a BrandGills account (a client served offline) are clients too.
  const leadRow = new Map<string, SalesLead>();
  const paidLeads: ReferredCustomer[] = leads
    .filter((l) => l.status === "paid" && !leadMatches.has(l.id))
    .map((l) => {
      const id = `lead-${l.id}`;
      leadRow.set(id, l);
      return {
        id,
        name: l.business_name,
        accountType: "lead",
        kind: "Paid lead",
        status: "no_account",
        joinedAt: l.updated_at || l.created_at,
        membershipPlan: null,
        purchases: 1,
        revenue: 0,
        source: "direct" as const,
        agentId: null,
        agentName: null,
        level: 0,
        overridePct: null,
        earned: 0,
        country: l.country,
        place: [l.city, l.state].filter(Boolean).join(", ") || null,
      };
    })
    .filter((c) => inSalesLocation(c, loc));
  const view: View = params.view === "direct" || params.view === "network" ? params.view : "all";
  const page = pageFrom(params.page);
  const q = (params.q ?? "").trim().toLowerCase();
  // Money in the currency of the country picked at the top (else the member's own).
  const money = (n: number) => fmtCurrencyLocalized(n, loc?.country || me.country);

  // Where this member's commission on each account stands: waiting for the admin ("pending") or paid out.
  const commissionOf = new Map<string, Set<string>>();
  for (const sale of ctx.sales) {
    if (!sale.customer_id) continue;
    const set = commissionOf.get(sale.customer_id) ?? new Set<string>();
    set.add(sale.status);
    commissionOf.set(sale.customer_id, set);
  }
  // On-site clients: on-site sales the admin checked and approved (Sales → Report On-site Sale),
  // and the ones the admin later marked expired. A recurring sale's monthly rows count with it.
  const onsiteRow = new Map<string, { sale: ReferralSale; months: ReferralSale[] }>();
  const onsiteClients: ReferredCustomer[] = fullCtx.sales
    .filter((s) => s.level === 0 && s.source === "onsite" && !s.recurring_parent_id && (s.status === "approved" || s.status === "paid" || !!s.expired_at))
    .map((s) => {
      const months = fullCtx.sales.filter((m) => m.level === 0 && m.recurring_parent_id === s.id);
      const live = [s, ...months].filter((m) => m.status === "approved" || m.status === "paid");
      const id = `onsite-${s.id}`;
      onsiteRow.set(id, { sale: s, months });
      commissionOf.set(id, new Set([s, ...months].map((m) => m.status)));
      return {
        id,
        name: s.customer_name || "On-site client",
        accountType: "onsite",
        kind: "On-site client",
        status: s.expired_at ? "expired" : "active",
        joinedAt: s.approved_at || s.created_at,
        membershipPlan: null,
        purchases: Math.max(1, live.length),
        revenue: live.reduce((n, m) => n + Number(m.sale_amount), 0),
        source: "direct" as const,
        agentId: null,
        agentName: null,
        level: 0,
        overridePct: null,
        earned: live.reduce((n, m) => n + Number(m.commission_amount), 0),
        country: null,
        place: null,
      };
    });
  const hasCommission = (c: ReferredCustomer, status: string) => commissionOf.get(c.id)?.has(status) ?? false;

  const matches = (c: ReferredCustomer) =>
    (!q || c.name.toLowerCase().includes(q) || (c.agentName ?? "").toLowerCase().includes(q)) &&
    (params.type !== "creator" || c.accountType === "creator") &&
    (params.type !== "brand" || c.accountType === "brand" || c.accountType === "agency") &&
    (params.type !== "onsite" || c.accountType === "onsite") &&
    (params.stage !== "lead" || c.purchases === 0) &&
    (params.stage !== "customer" || c.purchases > 0) &&
    (params.payment !== "paid" || hasCommission(c, "paid")) &&
    (params.payment !== "review" || hasCommission(c, "pending")) &&
    // Cancelled: the sale was cancelled, or BrandGills rejected the commission.
    (params.payment !== "cancelled" || hasCommission(c, "cancelled") || hasCommission(c, "rejected"));

  const direct = [...ctx.customers, ...paidLeads, ...onsiteClients];
  const network = ctx.networkCustomers;
  const all = [...direct, ...network].sort((a, b) => (a.joinedAt < b.joinedAt ? 1 : -1));
  const inView = view === "direct" ? direct : view === "network" ? network : all;
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const list = inView.filter(matches).filter((c) => (!fromIso || c.joinedAt >= fromIso) && (!toIso || c.joinedAt <= toIso));
  const rows = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const earned = (l: ReferredCustomer[]) => l.reduce((s, c) => s + c.earned, 0);
  const active = (l: ReferredCustomer[]) => l.filter((c) => c.purchases > 0).length;
  const tabHref = (v: View) => (v === "all" ? "/sales/customers" : `/sales/customers?view=${v}`);
  const countOf = (v: View) => (v === "direct" ? direct.length : v === "network" ? network.length : all.length);
  const sourceText = (c: ReferredCustomer) => (c.source === "direct" ? "Direct" : `Network · ${c.agentName ?? "Team member"} (${levelLabel(c.level)})`);

  return (
    <div>
      <PageHeader title="My Clients" sub="Your client portfolio: accounts you sourced directly, and accounts your sales team sourced, which earn you a Team Sales commission." />
      <div className="grid grid-4 mb-16">
        <MetricCard label="Total accounts" value={all.length} icon="users" note={`${active(all)} active clients`} />
        <MetricCard label="Direct accounts" value={direct.length} icon="target" note={`${active(direct)} active · ${money(earned(direct))} earned`} />
        <MetricCard label="Network accounts" value={network.length} icon="sales" note={`${active(network)} active · ${NETWORK_DEPTH} team levels`} />
        <MetricCard label="Commission earned" value={money(earned(all))} icon="coin" note={`${money(earned(network))} from Team Sales`} />
      </div>

      <div className="tabs scx-tabs">
        {VIEWS.map((v) => (
          <Link key={v.key} href={tabHref(v.key)} className={`tab-item${view === v.key ? " active" : ""}`}>
            {v.label}
            <span className="scx-tab-count">{countOf(v.key)}</span>
          </Link>
        ))}
      </div>

      <div className="table-wrap">
        <FilterBar
          basePath="/sales/customers"
          values={params}
          dates
          hidden={view === "all" ? {} : { view }}
          search={{ placeholder: view === "direct" ? "Account name" : "Account or agent name" }}
          selects={[
            {
              name: "type",
              label: "Type",
              options: [
                { value: "creator", label: "Creators" },
                { value: "brand", label: "Brands & agencies" },
                { value: "onsite", label: "On-site clients" },
              ],
            },
            {
              name: "stage",
              label: "Stage",
              options: [
                { value: "lead", label: "Leads" },
                { value: "customer", label: "Customers" },
              ],
            },
            {
              name: "payment",
              label: "Payment",
              options: [
                { value: "paid", label: "Paid" },
                { value: "review", label: "In review" },
                { value: "cancelled", label: "Cancelled" },
              ],
            },
          ]}
          right={
            <ExportCsvButton
              filename={`${view}-accounts.csv`}
              headers={["Account", "Type", "Source", "Sourced by", "Level", "Joined", "Stage", "Membership", "Purchases", "Revenue", "Your commission"]}
              rows={list.map((c) => [
                c.name,
                c.kind,
                c.source === "direct" ? "Direct" : "Network",
                c.agentName ?? "You",
                c.source === "direct" ? "" : levelLabel(c.level),
                fmtDate(c.joinedAt),
                c.purchases ? "Customer" : "Lead",
                c.membershipPlan ?? "",
                c.purchases,
                money(c.revenue),
                money(c.earned),
              ])}
            />
          }
        />

        {view === "network" ? (
          <NetworkTree team={ctx.team} accounts={network} visible={list} filtered={list.length !== network.length} money={money} overridePcts={ctx.overridePcts} />
        ) : (
          <>
            <DataTable<ReferredCustomer>
              rows={rows}
              emptyTitle={inView.length ? "No accounts match" : view === "direct" ? "No direct accounts yet" : "No accounts yet"}
              emptyDesc={inView.length ? "Try clearing the filters." : "Share your referral link: people who sign up with it show up here."}
              columns={[
                {
                  label: "Account",
                  render: (c) => (
                    <div className="admin-user-cell">
                      <span className="cell-primary">{c.name}</span>
                      <span className="text-xs text-muted">
                        {c.kind} · joined {fmtDate(c.joinedAt)}
                      </span>
                    </div>
                  ),
                },
                ...(view === "all"
                  ? [
                      {
                        label: "Source",
                        render: (c: ReferredCustomer) =>
                          leadRow.has(c.id) ? (
                            <span className="scx-src direct">My lead</span>
                          ) : onsiteRow.has(c.id) ? (
                            <span className="scx-src direct">On-site</span>
                          ) : c.source === "direct" ? (
                            <span className="scx-src direct">Direct</span>
                          ) : (
                            <span className="scx-src network" title={sourceText(c)}>
                              Network · {c.agentName ?? "Team"} <em>L{c.level}</em>
                            </span>
                          ),
                      },
                    ]
                  : []),
                { label: "Stage", render: (c) => (c.purchases ? <StatusBadge tone="success">Customer</StatusBadge> : <StatusBadge tone="warning">Lead</StatusBadge>) },
                {
                  label: "Lead status",
                  render: (c: ReferredCustomer) => {
                    const lead = leadOf.get(c.id) ?? leadRow.get(c.id);
                    return lead ? (
                      <Link href={`/sales/leads/${lead.id}`} title={lead.status_note ?? undefined}>
                        <StatusBadge tone={LEAD_STATUS_META[lead.status].tone}>{LEAD_STATUS_META[lead.status].label}</StatusBadge>
                      </Link>
                    ) : (
                      "—"
                    );
                  },
                },
                { label: "Membership", render: (c) => c.membershipPlan || "—" },
                { label: "Revenue", render: (c) => (c.revenue ? money(c.revenue) : "—") },
                { label: "Your commission", render: (c) => (c.earned ? <b className="scx-earn">{money(c.earned)}</b> : "—") },
                { label: "Account status", render: (c) => <StatusBadge tone={c.status === "active" ? "success" : c.status === "expired" ? "danger" : "neutral"}>{c.status.replace(/_/g, " ")}</StatusBadge> },
              ]}
              drawer={(c) => {
                const onsite = onsiteRow.get(c.id);
                if (onsite) {
                  const { sale, months } = onsite;
                  return {
                    title: c.name,
                    sub: (
                      <>
                        {sale.expired_at ? <StatusBadge tone="danger">Expired</StatusBadge> : <StatusBadge tone="success">Active</StatusBadge>}
                        <span>On-site client</span>
                      </>
                    ),
                    body: (
                      <>
                        <DetailSection title="Client">
                          <DetailList
                            items={[
                              { label: "Service", value: String(sale.item_label).replace(/ \(recurring month \d+\)$/, "") },
                              { label: "Sale type", value: months.length || sale.recurring ? "Recurring monthly" : "One-time" },
                              { label: "Reported", value: fmtDate(sale.created_at) },
                              { label: "Approved", value: sale.approved_at ? fmtDate(sale.approved_at) : "—" },
                              ...(sale.expired_at ? [{ label: "Expired", value: `${fmtDate(sale.expired_at)} · commission stopped` }] : []),
                              { label: "Revenue", value: c.revenue ? money(c.revenue) : "—" },
                              { label: "Your commission", value: c.earned ? money(c.earned) : "—" },
                            ]}
                          />
                        </DetailSection>
                        <DetailSection title="Sales">
                          <table className="dtable">
                            <thead>
                              <tr>
                                <th>Item</th>
                                <th>Date</th>
                                <th>Amount</th>
                                <th>Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {[sale, ...months].map((p) => (
                                <tr key={p.id}>
                                  <td>{p.item_label}</td>
                                  <td>{fmtDate(p.created_at)}</td>
                                  <td>{money(Number(p.sale_amount))}</td>
                                  <td>{commissionStatusLabel(p.status)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </DetailSection>
                      </>
                    ),
                  };
                }
                const paidLead = leadRow.get(c.id);
                if (paidLead)
                  return {
                    title: c.name,
                    sub: (
                      <>
                        <StatusBadge tone="success">Paid lead</StatusBadge>
                        <span>No BrandGills account yet</span>
                      </>
                    ),
                    body: (
                      <DetailSection title="Lead">
                        <DetailList
                          items={[
                            { label: "Contact", value: paidLead.contact_name || "—" },
                            { label: "Place", value: c.place ?? "—" },
                            { label: "Marked paid", value: fmtDate(paidLead.updated_at) },
                            { label: "Last comment", value: paidLead.status_note || "—" },
                          ]}
                        />
                        <Link href={`/sales/leads/${paidLead.id}`} className="btn btn-secondary btn-sm" style={{ marginTop: 12 }}>
                          <Icon name="external" size={13} /> Open lead
                        </Link>
                      </DetailSection>
                    ),
                  };
                const purchases = c.source === "direct" ? ctx.sales.filter((s) => s.level === 0 && s.customer_id === c.id) : [];
                const teamPurchases = c.source === "network" ? ctx.teamSales.filter((s) => s.customer_id === c.id && s.sales_id === c.agentId) : [];
                return {
                  title: c.name,
                  sub: (
                    <>
                      {c.purchases ? <StatusBadge tone="success">Customer</StatusBadge> : <StatusBadge tone="warning">Lead</StatusBadge>}
                      <span>{c.kind}</span>
                    </>
                  ),
                  body: (
                    <>
                      <DetailSection title="Account">
                        <DetailList
                          items={[
                            { label: "Account type", value: c.kind },
                            { label: "Source", value: sourceText(c) },
                            ...(c.source === "network" ? [{ label: "Your Team Sales share", value: c.overridePct != null ? `${c.overridePct}% of each sale` : "Not set for this level" }] : []),
                            { label: "Signed up", value: fmtDate(c.joinedAt) },
                            { label: "Account status", value: c.status.replace(/_/g, " ") },
                            { label: "Current membership", value: c.membershipPlan || "None" },
                            { label: "Purchases", value: String(c.purchases) },
                            { label: "Revenue", value: c.revenue ? money(c.revenue) : "—" },
                            { label: "Your commission", value: c.earned ? money(c.earned) : "—" },
                          ]}
                        />
                      </DetailSection>
                      <DetailSection title="Purchase history">
                        {purchases.length === 0 && teamPurchases.length === 0 ? (
                          <p className="text-sm text-muted">No purchases yet: this is still a lead.</p>
                        ) : (
                          <table className="dtable">
                            <thead>
                              <tr>
                                <th>Item</th>
                                <th>Date</th>
                                <th>Amount</th>
                                <th>Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {[...purchases, ...teamPurchases].map((p) => (
                                <tr key={p.id}>
                                  <td>{p.item_label}</td>
                                  <td>{fmtDate(p.created_at)}</td>
                                  <td>{money(Number(p.sale_amount))}</td>
                                  <td>{p.status}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </DetailSection>
                    </>
                  ),
                };
              }}
            />
            <Pagination basePath="/sales/customers" values={params} page={page} pageSize={PAGE_SIZE} total={list.length} />
          </>
        )}
      </div>
      <p className="text-xs text-muted mt-12">
        Contact details stay private to BrandGills. Need help closing a lead? <Link className="link" href="/sales/support">Ask the support team</Link>.
      </p>
    </div>
  );
}

function NetworkTree({
  team,
  accounts,
  visible,
  filtered,
  money,
  overridePcts,
}: {
  team: SalesMemberNode[];
  accounts: ReferredCustomer[];
  visible: ReferredCustomer[];
  filtered: boolean;
  money: (n: number) => string;
  overridePcts: number[];
}) {
  const sourcedBy = (id: string) => visible.filter((c) => c.agentId === id);
  const inNetwork = (t: SalesMemberNode) => t.depth <= NETWORK_DEPTH || accounts.some((c) => c.agentId === t.id);
  const levelOne = team.filter((t) => t.depth === 1);
  const childrenOf = (id: string) => team.filter((t) => t.sponsorId === id && t.depth === 2 && inNetwork(t));
  const placed = new Set([...levelOne.map((t) => t.id), ...levelOne.flatMap((t) => childrenOf(t.id).map((c) => c.id))]);
  const others = team.filter((t) => !placed.has(t.id) && inNetwork(t));
  const shows = (t: SalesMemberNode) => !filtered || sourcedBy(t.id).length > 0 || childrenOf(t.id).some((k) => sourcedBy(k.id).length > 0);

  if (team.length === 0) {
    return (
      <div className="scx-empty">
        <Icon name="sales" size={22} />
        <b>No team yet</b>
        <p>
          Recruit sales agents from <Link className="link" href="/sales/team">My Team</Link>. Accounts they source show up here, grouped under each agent.
        </p>
      </div>
    );
  }
  const groups = [...levelOne, ...others].filter(shows);
  if (groups.length === 0) {
    return (
      <div className="scx-empty">
        <Icon name="search" size={22} />
        <b>No accounts match</b>
        <p>Try clearing the filters.</p>
      </div>
    );
  }

  return (
    <div className="scx-tree">
      {groups.map((agent) => (
        <AgentGroup key={agent.id} agent={agent} accounts={sourcedBy(agent.id)} money={money} overridePct={overridePcts[agent.depth - 1]}>
          {agent.depth === 1 &&
            childrenOf(agent.id)
              .filter(shows)
              .map((kid) => <AgentGroup key={kid.id} agent={kid} parent={agent.name} accounts={sourcedBy(kid.id)} money={money} overridePct={overridePcts[kid.depth - 1]} nested />)}
        </AgentGroup>
      ))}
    </div>
  );
}

function AgentGroup({
  agent,
  parent,
  accounts,
  money,
  overridePct,
  nested,
  children,
}: {
  agent: SalesMemberNode;
  parent?: string;
  accounts: ReferredCustomer[];
  money: (n: number) => string;
  overridePct: number | undefined;
  nested?: boolean;
  children?: ReactNode;
}) {
  const revenue = accounts.reduce((s, c) => s + c.revenue, 0);
  const earned = accounts.reduce((s, c) => s + c.earned, 0);
  const activeCount = accounts.filter((c) => c.purchases > 0).length;
  return (
    <details className={`scx-agent${nested ? " nested" : ""}`} open>
      <summary>
        <span className={`scx-av lvl-${agent.depth}`}>{initialsOf(agent.name)}</span>
        <span className="scx-who">
          <b>{agent.name}</b>
          <small>
            {levelLabel(agent.depth)} · {parent ? `recruited by ${parent}` : agent.depth === 1 ? "your direct recruit" : "in your team"}
            {overridePct != null ? ` · ${overridePct}% Team Sales` : ""}
          </small>
        </span>
        <span className="scx-stats">
          <span>
            <b>{accounts.length}</b> accounts
          </span>
          <span>
            <b>{activeCount}</b> active
          </span>
          <span>
            <b>{revenue ? money(revenue) : "—"}</b> revenue
          </span>
          <span className="earn">
            <b>{earned ? money(earned) : "—"}</b> your Team Sales
          </span>
        </span>
        <Icon name="chevronDown" size={14} className="scx-caret" />
      </summary>
      <div className="scx-body">
        {accounts.length === 0 ? (
          <p className="scx-none">No accounts sourced yet.</p>
        ) : (
          <table className="dtable scx-table">
            <thead>
              <tr>
                <th>Account</th>
                <th>Stage</th>
                <th>Membership</th>
                <th>Revenue</th>
                <th>Your Team Sales %</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div className="admin-user-cell">
                      <span className="cell-primary">{c.name}</span>
                      <span className="text-xs text-muted">
                        {c.kind} · joined {fmtDate(c.joinedAt)}
                      </span>
                    </div>
                  </td>
                  <td>{c.purchases ? <StatusBadge tone="success">Customer</StatusBadge> : <StatusBadge tone="warning">Lead</StatusBadge>}</td>
                  <td>{c.membershipPlan || "—"}</td>
                  <td>{c.revenue ? money(c.revenue) : "—"}</td>
                  <td>{c.earned ? <b className="scx-earn">{money(c.earned)}</b> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {children}
      </div>
    </details>
  );
}
