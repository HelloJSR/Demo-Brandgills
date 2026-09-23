import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { ACCOUNT_STATUS_LABEL, ACCOUNT_STATUS_TONE, PAGE_SIZE, accountLabel, displayName, getEmailsMap, pageFrom, sanitizeSearch } from "@/lib/admin/data";
import { Icon } from "@/components/icons/Icon";
import { fmtDate, fmtAdmin, toAdmin, ADMIN_CURRENCY_CODE } from "@/lib/format";
import { ACCOUNT_STATUSES, type AccountStatus, type AccountType } from "@brandgills/shared";

type Search = { q?: string; role?: string; status?: string; page?: string };

const ROLE_FILTERS = [
  { value: "creator", label: "Creator" },
  { value: "brand", label: "Brand" },
  { value: "agency", label: "Agency" },
  { value: "agent", label: "Agent" },
  { value: "sales", label: "Sales Team" },
  { value: "admin", label: "Administrator" },
];

interface UserRow {
  id: string;
  account_type: AccountType;
  status: AccountStatus;
  full_name: string | null;
  business_name: string | null;
  username: string | null;
  mobile: string | null;
  wallet_balance: number;
  credits: number;
  membership_plan: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const page = pageFrom(params.page);
  const q = sanitizeSearch(params.q);
  const role = ROLE_FILTERS.some((f) => f.value === params.role) ? params.role : undefined;
  const status = ACCOUNT_STATUSES.includes(params.status as AccountStatus) ? (params.status as AccountStatus) : undefined;

  const supabase = await createClient();
  // Brand / Agency / Agent are all "brand" accounts, told apart by their
  // business_type label (missing = brand, for accounts created before it).
  const typeFilter = (type: string) =>
    type === "brand"
      ? { account: "brand", businessOr: "metadata->>business_type.eq.brand,metadata->>business_type.is.null" }
      : type === "agency" || type === "agent"
        ? { account: "brand", businessOr: `metadata->>business_type.eq.${type}` }
        : { account: type, businessOr: null };
  const countType = async (type: string) => {
    const f = typeFilter(type);
    let q = supabase.from("profiles").select("id", { count: "exact", head: true }).eq("account_type", f.account);
    if (f.businessOr) q = q.or(f.businessOr);
    return (await q).count ?? 0;
  };

  let query = supabase
    .from("profiles")
    .select("id, account_type, status, full_name, business_name, username, mobile, wallet_balance, credits, membership_plan, metadata, created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (role) {
    const f = typeFilter(role);
    query = query.eq("account_type", f.account);
    if (f.businessOr) query = query.or(f.businessOr);
  }
  if (status) query = query.eq("status", status);
  if (q) query = query.or(`full_name.ilike.%${q}%,business_name.ilike.%${q}%,username.ilike.%${q}%,mobile.ilike.%${q}%`);

  const [{ data, count }, creators, brands, agencies, agents, sales] = await Promise.all([
    query,
    countType("creator"),
    countType("brand"),
    countType("agency"),
    countType("agent"),
    countType("sales"),
  ]);

  const rows = (data ?? []) as UserRow[];
  const emails = await getEmailsMap(rows.map((r) => r.id));

  return (
    <div>
      <PageHeader
        title="All Users"
        actions={
          <Link href="/admin/sales?add=1" className="btn btn-secondary">
            <Icon name="plus" size={15} /> Add Sales Member
          </Link>
        }
      />

      <div className="grid grid-5 mb-16">
        <MetricCard label="Creators" value={creators} icon="creators" note="Influencer accounts" />
        <MetricCard label="Brands" value={brands} icon="building" note="Brand Portal" />
        <MetricCard label="Agencies" value={agencies} icon="brands" note="Brand Portal" />
        <MetricCard label="Agents" value={agents} icon="users" note="Brand Portal" />
        <MetricCard label="Sales Team" value={sales} icon="sales" note="Added by admin" />
      </div>

      <div className="table-wrap">
        <FilterBar
          basePath="/admin/users"
          values={params}
          search={{ placeholder: "Name, username or mobile" }}
          selects={[
            { name: "role", label: "Type", options: ROLE_FILTERS },
            { name: "status", label: "Status", options: ACCOUNT_STATUSES.map((s) => ({ value: s, label: ACCOUNT_STATUS_LABEL[s] })) },
          ]}
          right={
            <ExportCsvButton
              filename="brandgills-users.csv"
              headers={["Name", "Email", "Role", "Status", "Mobile", `Wallet (${ADMIN_CURRENCY_CODE})`, "Credits", "Membership", "Joined"]}
              rows={rows.map((r) => [
                displayName(r),
                emails.get(r.id) ?? "",
                accountLabel(r),
                ACCOUNT_STATUS_LABEL[r.status],
                r.mobile ?? "",
                toAdmin(r.wallet_balance),
                r.credits ?? 0,
                r.membership_plan ?? "",
                fmtDate(r.created_at),
              ])}
            />
          }
        />
        <DataTable<UserRow>
          rows={rows}
          emptyTitle="No users match"
          emptyDesc="Try a different search or clear the filters."
          columns={[
            {
              label: "User",
              render: (r) => (
                <Link href={`/admin/users/${r.id}`} className="admin-user-cell">
                  <span className="cell-primary">{displayName(r)}</span>
                  <span className="text-xs text-muted">{emails.get(r.id) ?? (r.username ? `@${r.username}` : "")}</span>
                </Link>
              ),
            },
            { label: "Type", render: (r) => accountLabel(r) },
            { label: "Status", render: (r) => <StatusBadge tone={ACCOUNT_STATUS_TONE[r.status]}>{ACCOUNT_STATUS_LABEL[r.status]}</StatusBadge> },
            { label: "Wallet", render: (r) => fmtAdmin(Number(r.wallet_balance ?? 0)) },
            { label: "Credits", render: (r) => r.credits ?? 0 },
            { label: "Membership", render: (r) => r.membership_plan || <span className="text-muted">—</span> },
            { label: "Joined", render: (r) => fmtDate(r.created_at) },
            {
              label: "",
              render: (r) => (
                <Link href={`/admin/users/${r.id}`} className="btn btn-secondary btn-sm">
                  Manage
                </Link>
              ),
            },
          ]}
        />
        <Pagination basePath="/admin/users" values={params} page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
      </div>
    </div>
  );
}
