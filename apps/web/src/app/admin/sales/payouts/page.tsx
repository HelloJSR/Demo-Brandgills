import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { requireRole } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { DateCell, MoneyCell, PersonCell } from "@/components/ui/cells";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { PAGE_SIZE, dateRange, pageFrom, sanitizeSearch } from "@/lib/admin/data";
import { fmtDate } from "@/lib/format";
import { markSalesPayoutPaid, rejectSalesPayout } from "../../withdrawals/actions";
import { getAdminMoney } from "@/lib/admin/money";

// Admin → Finance → Sales Team & Referrals → Sales Payouts: what the sales team
// asked to withdraw (migration 0070). Pay it from the bank, then mark it paid with
// the bank reference, or reject it with a reason the member sees.

type Search = { status?: string; q?: string; from?: string; to?: string; range?: string; page?: string };
type Req = {
  id: string;
  sales_id: string;
  amount: number;
  platform_fee: number;
  net_amount: number;
  payout_method: string | null;
  payout_details: Record<string, string>;
  status: string;
  admin_note: string | null;
  requested_at: string;
  processed_at: string | null;
};

const STATUSES = ["pending", "paid", "rejected"];
const TONE: Record<string, string> = { pending: "warning", paid: "success", rejected: "danger" };
const LABEL: Record<string, string> = { pending: "Pending", paid: "Paid", rejected: "Rejected" };

export default async function AdminSalesPayoutsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { fmtAdmin, ADMIN_CURRENCY_CODE } = await getAdminMoney();
  await requireRole("admin");
  const params = await searchParams;
  const page = pageFrom(params.page);
  const db = createAdminClient();
  const q = sanitizeSearch(params.q);
  const { fromIso, toIso } = dateRange(params.from, params.to);

  let query = db
    .from("sales_payout_requests")
    .select("*", { count: "exact" })
    .order("requested_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (params.status && STATUSES.includes(params.status)) query = query.eq("status", params.status);
  if (fromIso) query = query.gte("requested_at", fromIso);
  if (toIso) query = query.lte("requested_at", toIso);
  if (q) {
    const { data: matched } = await db
      .from("profiles")
      .select("id")
      .eq("account_type", "sales")
      .or(`full_name.ilike.%${q}%,username.ilike.%${q}%,referral_code.ilike.%${q}%,mobile.ilike.%${q}%`)
      .limit(200);
    const ids = (matched ?? []).map((r) => r.id as string);
    query = query.in("sales_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  }

  const [{ data, count, error }, { data: summary }] = await Promise.all([query, db.from("sales_payout_requests").select("status, net_amount").limit(5000)]);
  // Before migration 0070 the table doesn't exist: show an empty page rather than failing.
  const rows = (error ? [] : (data ?? [])) as unknown as Req[];
  const people = rows.length ? await getPublicProfilesByIds(rows.map((r) => r.sales_id)) : new Map();
  const all = (summary ?? []) as { status: string; net_amount: number }[];
  const sum = (status: string) => all.filter((r) => r.status === status).reduce((s, r) => s + Number(r.net_amount ?? 0), 0);
  const nameOf = (id: string) => people.get(id)?.full_name || people.get(id)?.username || "Sales member";

  return (
    <div>
      <PageHeader
        title="Sales Payouts"
        sub="Withdrawal requests from the sales team. Pay from the bank, then mark paid with the bank reference."
        actions={
          <Link href="/admin/pricing/payouts" className="btn btn-secondary btn-sm">
            <Icon name="settings" size={14} /> Payout rules
          </Link>
        }
      />

      <div className="grid grid-3 mb-16">
        <MetricCard label="Waiting to be paid" value={String(all.filter((r) => r.status === "pending").length)} icon="clock" note={`${fmtAdmin(sum("pending"))} to send`} />
        <MetricCard label="Paid" value={fmtAdmin(sum("paid"))} icon="checkCircle" note={`${all.filter((r) => r.status === "paid").length} payouts`} />
        <MetricCard label="Rejected" value={String(all.filter((r) => r.status === "rejected").length)} icon="close" note="Returned to the member" />
      </div>

      <div className="table-wrap">
        <FilterBar
          basePath="/admin/sales/payouts"
          values={params}
          search={{ placeholder: "Search sales member" }}
          dates
          selects={[{ name: "status", label: "Status", options: STATUSES.map((s) => ({ value: s, label: LABEL[s] })) }]}
          right={
            <ExportCsvButton
              filename="brandgills-sales-payouts.csv"
              headers={["Requested", "Sales member", "Method", `Amount (${ADMIN_CURRENCY_CODE})`, `Fee (${ADMIN_CURRENCY_CODE})`, `Sent (${ADMIN_CURRENCY_CODE})`, "Status", "Bank reference / note"]}
              rows={rows.map((r) => [fmtDate(r.requested_at), nameOf(r.sales_id), r.payout_method ?? "", Number(r.amount), Number(r.platform_fee), Number(r.net_amount), LABEL[r.status] ?? r.status, r.admin_note ?? ""])}
            />
          }
        />
        <DataTable<Req>
          rows={rows}
          emptyTitle="No sales payout requests"
          emptyDesc="When a sales member asks to withdraw their commission, it shows up here."
          columns={[
            {
              label: "Sales member",
              render: (r) => {
                const p = people.get(r.sales_id);
                return <PersonCell name={nameOf(r.sales_id)} sub={p?.username ? `@${p.username.replace(/^@/, "")}` : undefined} href={`/admin/users/${r.sales_id}`} avatarUrl={p?.avatar_url} />;
              },
            },
            { label: "Requested", render: (r) => <DateCell value={r.requested_at} />, nowrap: true },
            {
              label: "Send money to",
              render: (r) => (
                <span className="cell-stack">
                  <b className="cell-primary">{r.payout_details?.holder_name}</b>
                  {r.payout_method === "bank" && (
                    <span className="cell-sub">
                      {r.payout_details?.account} · IFSC {r.payout_details?.ifsc}
                    </span>
                  )}
                  {r.payout_method === "iban" && (
                    <span className="cell-sub">
                      {r.payout_details?.iban} · SWIFT {r.payout_details?.swift}
                    </span>
                  )}
                </span>
              ),
            },
            { label: "Amount", render: (r) => fmtAdmin(Number(r.amount)), align: "right" as const, nowrap: true },
            { label: "Fee", render: (r) => (Number(r.platform_fee) > 0 ? fmtAdmin(Number(r.platform_fee)) : "—"), align: "right" as const, nowrap: true },
            { label: "You send", render: (r) => <MoneyCell>{fmtAdmin(Number(r.net_amount))}</MoneyCell>, align: "right" as const, nowrap: true },
            { label: "Status", render: (r) => <StatusBadge tone={TONE[r.status] ?? "neutral"}>{LABEL[r.status] ?? r.status}</StatusBadge> },
            {
              label: "Action",
              render: (r) =>
                r.status === "pending" ? (
                  <div className="wd-actions">
                    <form action={markSalesPayoutPaid.bind(null, r.id)}>
                      <input name="reference" type="text" placeholder="Bank reference (UTR)" aria-label="Bank payment reference (UTR)" />
                      <button type="submit" className="btn btn-gold btn-sm">
                        Mark Paid
                      </button>
                    </form>
                    <form action={rejectSalesPayout.bind(null, r.id)}>
                      <input name="admin_note" type="text" placeholder="Reason (optional)" aria-label="Reason for rejecting" />
                      <button type="submit" className="btn btn-secondary btn-sm">
                        Reject
                      </button>
                    </form>
                  </div>
                ) : (
                  <span className="cell-stack">
                    <span className="cell-primary cell-plain">{fmtDate(r.processed_at ?? r.requested_at)}</span>
                    {r.admin_note && <span className="cell-sub">{r.admin_note}</span>}
                  </span>
                ),
            },
          ]}
        />
        <Pagination basePath="/admin/sales/payouts" values={params} page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
      </div>
    </div>
  );
}
