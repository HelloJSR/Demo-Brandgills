import Link from "next/link";
import { requireRole } from "@/lib/auth/require-role";
import { getSalesContext, type ReferredCustomer } from "@/lib/sales-portal";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { DetailList, DetailSection } from "@/components/ui/DrawerRow";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { PAGE_SIZE, pageFrom } from "@/lib/admin/data";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";

type Search = { q?: string; type?: string; stage?: string; page?: string };

// Customers who joined through the member's link — leads until they buy.
export default async function SalesCustomersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const me = await requireRole("sales");
  const ctx = await getSalesContext(me);
  const page = pageFrom(params.page);
  const q = (params.q ?? "").trim().toLowerCase();

  let list = ctx.customers;
  if (q) list = list.filter((c) => c.name.toLowerCase().includes(q));
  if (params.type === "creator") list = list.filter((c) => c.accountType === "creator");
  if (params.type === "brand") list = list.filter((c) => c.accountType === "brand" || c.accountType === "agency");
  if (params.stage === "lead") list = list.filter((c) => c.purchases === 0);
  if (params.stage === "customer") list = list.filter((c) => c.purchases > 0);
  const rows = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const buyers = ctx.customers.filter((c) => c.purchases > 0);
  const money = (n: number) => fmtCurrencyLocalized(n, me.country);

  return (
    <div>
      <PageHeader title="My Customers" sub="Everyone who signed up with your referral link. Leads become customers when they buy a membership or service." />
      <div className="grid grid-4 mb-16">
        <MetricCard label="Sign-ups" value={ctx.customers.length} icon="users" />
        <MetricCard label="Leads" value={ctx.customers.length - buyers.length} icon="clock" note="Signed up, not bought yet" />
        <MetricCard label="Paying customers" value={buyers.length} icon="checkCircle" />
        <MetricCard label="Conversion" value={ctx.customers.length ? `${Math.round((buyers.length / ctx.customers.length) * 100)}%` : "—"} icon="trendUp" />
      </div>
      <div className="table-wrap">
        <FilterBar
          basePath="/sales/customers"
          values={params}
          search={{ placeholder: "Customer name" }}
          selects={[
            {
              name: "type",
              label: "Type",
              options: [
                { value: "creator", label: "Creators" },
                { value: "brand", label: "Brands & agencies" },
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
          ]}
          right={
            <ExportCsvButton
              filename="my-customers.csv"
              headers={["Name", "Type", "Joined", "Stage", "Membership", "Purchases", "Revenue"]}
              rows={list.map((c) => [c.name, c.accountType, fmtDate(c.joinedAt), c.purchases ? "Customer" : "Lead", c.membershipPlan ?? "", c.purchases, money(c.revenue)])}
            />
          }
        />
        <DataTable<ReferredCustomer>
          rows={rows}
          emptyTitle={ctx.customers.length ? "No customers match" : "No sign-ups yet"}
          emptyDesc={ctx.customers.length ? "Try clearing the filters." : "Share your referral link — people who sign up with it show up here."}
          columns={[
            {
              label: "Customer",
              render: (c) => (
                <div className="admin-user-cell">
                  <span className="cell-primary">{c.name}</span>
                  <span className="text-xs text-muted" style={{ textTransform: "capitalize" }}>
                    {c.accountType} · joined {fmtDate(c.joinedAt)}
                  </span>
                </div>
              ),
            },
            { label: "Stage", render: (c) => (c.purchases ? <StatusBadge tone="success">Customer</StatusBadge> : <StatusBadge tone="warning">Lead</StatusBadge>) },
            { label: "Membership", render: (c) => c.membershipPlan || "—" },
            { label: "Purchases", render: (c) => c.purchases },
            { label: "Revenue", render: (c) => (c.revenue ? money(c.revenue) : "—") },
            { label: "Account", render: (c) => <StatusBadge tone={c.status === "active" ? "success" : "neutral"}>{c.status.replace(/_/g, " ")}</StatusBadge> },
          ]}
          drawer={(c) => {
            const purchases = ctx.sales.filter((s) => s.level === 0 && s.customer_id === c.id);
            return {
              title: c.name,
              sub: (
                <>
                  {c.purchases ? <StatusBadge tone="success">Customer</StatusBadge> : <StatusBadge tone="warning">Lead</StatusBadge>}
                  <span style={{ textTransform: "capitalize" }}>{c.accountType}</span>
                </>
              ),
              body: (
                <>
                  <DetailSection title="Customer">
                    <DetailList
                      items={[
                        { label: "Account type", value: <span style={{ textTransform: "capitalize" }}>{c.accountType}</span> },
                        { label: "Signed up", value: fmtDate(c.joinedAt) },
                        { label: "Account status", value: c.status.replace(/_/g, " ") },
                        { label: "Current membership", value: c.membershipPlan || "None" },
                        { label: "Purchases through you", value: String(c.purchases) },
                        { label: "Revenue", value: c.revenue ? money(c.revenue) : "—" },
                      ]}
                    />
                  </DetailSection>
                  <DetailSection title="Purchase history">
                    {purchases.length === 0 ? (
                      <p className="text-sm text-muted">No purchases yet — this is still a lead.</p>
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
                          {purchases.map((p) => (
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
      </div>
      <p className="text-xs text-muted mt-12">
        Contact details stay private to BrandGills. Need help closing a lead? <Link className="link" href="/sales/support">Ask the support team</Link>.
      </p>
    </div>
  );
}
