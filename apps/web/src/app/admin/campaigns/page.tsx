import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { StackCell } from "@/components/ui/cells";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { PAGE_SIZE, dateRange, displayName, getProfilesMap, humanize, pageFrom, sanitizeSearch } from "@/lib/admin/data";
import { CollabCard } from "@/components/campaigns/CollabCard";
import { getLocationScope, intersectIds } from "@/lib/admin/location";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { CAMPAIGN_STATUSES, CAMPAIGN_STATUS_TONE } from "@/lib/admin/status";
import { fmtDate } from "@/lib/format";
import { CAMPAIGN_TYPES, CAMPAIGN_TYPE_META, OFFERED_CAMPAIGN_TYPES } from "@brandgills/shared";
import { getAdminMoney } from "@/lib/admin/money";

type Search = { view?: string; archived?: string; q?: string; status?: string; type?: string; visibility?: string; from?: string; to?: string; page?: string };

interface CampaignRow {
  id: string;
  brand_id: string;
  title: string;
  campaign_type: string;
  visibility: string;
  status: string;
  budget: number | null;
  creator_slots: number;
  eligibility?: { open_slots?: boolean } | null;
  application_deadline: string | null;
  created_at: string;
  description: string | null;
  cover_url: string | null;
  category: string | null;
  platforms: string[] | null;
  deliverables: string[] | null;
}

export default async function AdminCampaignsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { fmtAdmin, toAdmin, ADMIN_CURRENCY_CODE } = await getAdminMoney();
  const params = await searchParams;
  const page = pageFrom(params.page);
  const q = sanitizeSearch(params.q);
  const geo = await getLocationScope();
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const supabase = await createClient();

  let query = supabase
    .from("campaigns")
    .select(`id, brand_id, title, campaign_type, visibility, status, budget, creator_slots, eligibility, application_deadline, created_at, description, cover_url, category, platforms, deliverables${geo.country ? ", profiles!inner(country)" : ""}`, { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (params.status && (CAMPAIGN_STATUSES as readonly string[]).includes(params.status)) query = query.eq("status", params.status);
  if (params.type && (CAMPAIGN_TYPES as readonly string[]).includes(params.type)) query = query.eq("campaign_type", params.type);
  if (params.visibility && ["public", "invite_only", "private"].includes(params.visibility)) query = query.eq("visibility", params.visibility);
  if (q) query = query.ilike("title", `%${q}%`);
  // Campaigns follow the brand's location.
  if (geo.country) query = query.eq("profiles.country", geo.country);
  if (geo.ids) query = query.in("brand_id", geo.ids);
  // Archived by the brand (migration 0046).
  if (params.archived === "yes") query = query.not("archived_at", "is", null);
  if (fromIso) query = query.gte("created_at", fromIso);
  if (toIso) query = query.lte("created_at", toIso);

  const [{ data, count }, { data: budgets }] = await Promise.all([
    query,
    supabase.from("campaigns").select("status, budget").limit(10000),
  ]);
  const rows = (data ?? []) as unknown as CampaignRow[];
  const view = params.view === "list" ? "list" : "grid";
  const brands = await getProfilesMap(rows.map((r) => r.brand_id));
  // Grid cards also show the brand's logo and how many creators have applied.
  const [brandCards, { data: appRows }] =
    view === "grid" && rows.length
      ? await Promise.all([
          getPublicProfilesByIds(rows.map((r) => r.brand_id)),
          supabase.from("campaign_applications").select("campaign_id").in("campaign_id", rows.map((r) => r.id)).limit(10000),
        ])
      : [new Map<string, { avatarUrl: string | null; verified: boolean }>(), { data: [] as { campaign_id: string }[] }];
  const applicantsBy = new Map<string, number>();
  for (const a of (appRows ?? []) as { campaign_id: string }[]) applicantsBy.set(a.campaign_id, (applicantsBy.get(a.campaign_id) ?? 0) + 1);
  const viewHref = (v: "grid" | "list") => `/admin/campaigns?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).filter(([k, x]) => !!x && k !== "view" && k !== "page") as [string, string][]), view: v })}`;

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
          hidden={{ view }}
          rightBefore={
            <div className="fx-tabs" role="group" aria-label="View" style={{ margin: 0 }}>
              <Link href={viewHref("grid")} className={view === "grid" ? "active" : ""}>
                Grid
              </Link>
              <Link href={viewHref("list")} className={view === "list" ? "active" : ""}>
                List
              </Link>
            </div>
          }
          search={{ placeholder: "Campaign title" }}
          dates
          selects={[
            { name: "status", label: "Status", options: CAMPAIGN_STATUSES.map((s) => ({ value: s, label: humanize(s) })) },
            { name: "type", label: "Type", options: OFFERED_CAMPAIGN_TYPES.map((t) => ({ value: t, label: CAMPAIGN_TYPE_META[t].label })) },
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
        {view === "grid" ? (
          rows.length === 0 ? (
            <div className="text-sm text-muted" style={{ padding: 24 }}>
              No campaigns found.
            </div>
          ) : (
            <div className="fx-grid" style={{ padding: "0 16px 16px" }}>
              {rows.map((r) => {
                const brand = brands.get(r.brand_id);
                const card = brandCards.get(r.brand_id);
                const applicants = applicantsBy.get(r.id) ?? 0;
                return (
                  <CollabCard
                    key={r.id}
                    href={`/admin/campaigns/${r.id}`}
                    coverUrl={r.cover_url}
                    brand={{ name: displayName(brand), logoUrl: card?.avatarUrl ?? null, verified: !!card?.verified }}
                    chips={[r.category, CAMPAIGN_TYPE_META[r.campaign_type as keyof typeof CAMPAIGN_TYPE_META]?.label.replace(/ Campaign$/, "") ?? humanize(r.campaign_type)]}
                    title={r.title}
                    description={r.description}
                    money={r.budget ? fmtAdmin(Number(r.budget)) : null}
                    deadline={r.application_deadline}
                    tags={[...(r.deliverables ?? []), ...(r.platforms ?? [])].map((label) => ({ label }))}
                    coverStart={
                      <span className="cc-badge gold">
                        {humanize(r.status)}
                        {archivedIds.has(r.id) ? " · Archived" : ""}
                      </span>
                    }
                    coverEnd={<span className="cc-badge">{applicants} applied · {r.eligibility?.open_slots ? "no limit" : `${r.creator_slots} slot${r.creator_slots === 1 ? "" : "s"}`}</span>}
                  />
                );
              })}
            </div>
          )
        ) : (
        <DataTable<CampaignRow>
          rows={rows}
          emptyTitle="No campaigns found"
          columns={[
            {
              label: "Campaign",
              render: (r) => (
                <StackCell href={`/admin/campaigns/${r.id}`} title={r.title} sub={displayName(brands.get(r.brand_id))} />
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
            { label: "Budget", render: (r) => fmtAdmin(Number(r.budget ?? 0)), align: "right" as const, nowrap: true },
            { label: "Deadline", render: (r) => (r.application_deadline ? fmtDate(r.application_deadline) : "—"), nowrap: true },
            { label: "Created", render: (r) => fmtDate(r.created_at), nowrap: true },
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
        )}
        <Pagination basePath="/admin/campaigns" values={params} page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
      </div>
    </div>
  );
}
