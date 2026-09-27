import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { PAGE_SIZE, dateRange, displayName, getProfilesMap, humanize, pageFrom, sanitizeSearch } from "@/lib/admin/data";
import { CAMPAIGN_STATUSES, CAMPAIGN_STATUS_TONE } from "@/lib/admin/status";
import { fmtDate, fmtAdmin, toAdmin, ADMIN_CURRENCY_CODE } from "@/lib/format";
import { CAMPAIGN_TYPES, CAMPAIGN_TYPE_META } from "@brandgills/shared";

type Search = { archived?: string; q?: string; status?: string; type?: string; visibility?: string; from?: string; to?: string; page?: string };

interface CampaignRow {
  id: string;
  brand_id: string;
  title: string;
  campaign_type: string;
  visibility: string;
  status: string;
  budget: number | null;
  creator_slots: number;
  application_deadline: string | null;
  created_at: string;
}

export default async function AdminCampaignsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const page = pageFrom(params.page);
  const q = sanitizeSearch(params.q);
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const supabase = await createClient();

  let query = supabase
    .from("campaigns")
    .select("id, brand_id, title, campaign_type, visibility, status, budget, creator_slots, application_deadline, created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (params.status && (CAMPAIGN_STATUSES as readonly string[]).includes(params.status)) query = query.eq("status", params.status);
  if (params.type && (CAMPAIGN_TYPES as readonly string[]).includes(params.type)) query = query.eq("campaign_type", params.type);
  if (params.visibility && ["public", "invite_only", "private"].includes(params.visibility)) query = query.eq("visibility", params.visibility);
  if (q) query = query.ilike("title", `%${q}%`);
  // Archived by the brand (migration 0046).
  if (params.archived === "yes") query = query.not("archived_at", "is", null);
  if (fromIso) query = query.gte("created_at", fromIso);
  if (toIso) query = query.lte("created_at", toIso);

  const [{ data, count }, { data: budgets }] = await Promise.all([
    query,
    supabase.from("campaigns").select("status, budget").limit(10000),
  ]);
  const rows = (data ?? []) as CampaignRow[];
  const brands = await getProfilesMap(rows.map((r) => r.brand_id));

  const all = (budgets ?? []) as { status: string; budget: number | null }[];
  const live = all.filter((c) => !["draft", "completed", "cancelled", "archived"].includes(c.status));
  const { data: archivedRows } = rows.length ? await supabase.from("campaigns").select("id").in("id", rows.map((r) => r.id)).not("archived_at", "is", null) : { data: [] };
  const archivedIds = new Set(((archivedRows ?? []) as { id: string }[]).map((r) => r.id));
  const [{ count: appCount }] = await Promise.all([supabase.from("campaign_applications").select("id", { count: "exact", head: true })]);

  return (
    <div>
      <PageHeader title="Campaigns" />
      <div className="grid grid-4 mb-16">
        <MetricCard label="Total Campaigns" value={all.length} icon="campaigns" />
        <MetricCard label="Live Now" value={live.length} icon="rocket" />
        <MetricCard label="Live Budget" value={fmtAdmin(live.reduce((s, c) => s + Number(c.budget ?? 0), 0))} icon="wallet" />
        <MetricCard label="Applications Received" value={appCount ?? 0} icon="send" />
      </div>

      <div className="table-wrap">
        <FilterBar
          basePath="/admin/campaigns"
          values={params}
          search={{ placeholder: "Campaign title" }}
          dates
          selects={[
            { name: "status", label: "Status", options: CAMPAIGN_STATUSES.map((s) => ({ value: s, label: humanize(s) })) },
            { name: "type", label: "Type", options: CAMPAIGN_TYPES.map((t) => ({ value: t, label: CAMPAIGN_TYPE_META[t].label })) },
            { name: "archived", label: "Archive", options: [{ value: "yes", label: "Archived by brand" }] },
            {
              name: "visibility",
              label: "Visibility",
              options: [
                { value: "public", label: "Public" },
                { value: "invite_only", label: "Invite only" },
                { value: "private", label: "Private" },
              ],
            },
          ]}
          right={
            <ExportCsvButton
              filename="brandgills-campaigns.csv"
              headers={["Title", "Brand", "Type", "Visibility", "Status", `Budget (${ADMIN_CURRENCY_CODE})`, "Slots", "Created"]}
              rows={rows.map((r) => [
                r.title,
                displayName(brands.get(r.brand_id)),
                humanize(r.campaign_type),
                humanize(r.visibility),
                humanize(r.status),
                toAdmin(r.budget),
                r.creator_slots,
                fmtDate(r.created_at),
              ])}
            />
          }
        />
        <DataTable<CampaignRow>
          rows={rows}
          emptyTitle="No campaigns found"
          columns={[
            {
              label: "Campaign",
              render: (r) => (
                <Link href={`/admin/campaigns/${r.id}`} className="admin-user-cell">
                  <span className="cell-primary">{r.title}</span>
                  <span className="text-xs text-muted">{displayName(brands.get(r.brand_id))}</span>
                </Link>
              ),
            },
            { label: "Type", render: (r) => CAMPAIGN_TYPE_META[r.campaign_type as keyof typeof CAMPAIGN_TYPE_META]?.label ?? humanize(r.campaign_type) },
            { label: "Visibility", render: (r) => humanize(r.visibility) },
            {
              label: "Status",
              render: (r) => (
                <>
                  <StatusBadge tone={CAMPAIGN_STATUS_TONE[r.status] ?? "neutral"}>{humanize(r.status)}</StatusBadge>
                  {archivedIds.has(r.id) && (
                    <>
                      {" "}
                      <StatusBadge tone="neutral">Archived</StatusBadge>
                    </>
                  )}
                </>
              ),
            },
            { label: "Budget", render: (r) => fmtAdmin(Number(r.budget ?? 0)) },
            { label: "Deadline", render: (r) => (r.application_deadline ? fmtDate(r.application_deadline) : "—") },
            { label: "Created", render: (r) => fmtDate(r.created_at) },
            {
              label: "",
              render: (r) => (
                <Link href={`/admin/campaigns/${r.id}`} className="btn btn-secondary btn-sm">
                  Review
                </Link>
              ),
            },
          ]}
        />
        <Pagination basePath="/admin/campaigns" values={params} page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
      </div>
    </div>
  );
}
