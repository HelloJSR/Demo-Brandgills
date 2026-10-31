import Link from "next/link";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { StackCell } from "@/components/ui/cells";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { PAGE_SIZE, displayName, getProfilesMap, humanize, pageFrom, dateRange } from "@/lib/admin/data";
import { getLocationScope } from "@/lib/admin/location";
import { OWNER_JOIN, geoCols, geoWhere } from "@/lib/admin/geo-scope";
import { DELIVERABLE_STATUS_TONE } from "@/lib/admin/status";
import { fmtDate } from "@/lib/format";
import { DELIVERABLE_STATUSES } from "@brandgills/shared";

type Search = { status?: string; overdue?: string; from?: string; to?: string; range?: string; page?: string };

interface DeliverableRow {
  id: string;
  collaboration_id: string;
  type: string;
  status: string;
  due_date: string | null;
  submission_url: string | null;
  updated_at: string;
  collaborations: { brand_id: string; creator_id: string } | null;
}

// Platform-wide deliverable timelines (§4.9 "Administrator — monitor campaign
// timelines and resolve scheduling issues").
export default async function AdminDeliverablesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const page = pageFrom(params.page);
  const today = new Date().toISOString().slice(0, 10);
  const supabase = await createClient();
  const geo = await getLocationScope();
  const dealCols = geo.country ? "collaborations!inner(brand_id, creator_id, brand:profiles!brand_id!inner(country))" : "collaborations(brand_id, creator_id)";

  let query = supabase
    .from("deliverables")
    .select(`id, collaboration_id, type, status, due_date, submission_url, updated_at, ${dealCols}`, { count: "exact" })
    .order("due_date", { ascending: true, nullsFirst: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (params.status && (DELIVERABLE_STATUSES as readonly string[]).includes(params.status)) query = query.eq("status", params.status);
  if (params.overdue === "1") query = query.lt("due_date", today).in("status", ["pending", "revision_requested"]);

  const { fromIso, toIso } = dateRange(params.from, params.to);
  if (fromIso) query = query.gte("updated_at", fromIso);
  if (toIso) query = query.lte("updated_at", toIso);
  query = geoWhere(query, geo, "collaborations.brand.country", "collaborations.brand_id");

  const [{ data, count }, { data: statusRows }] = await Promise.all([
    query,
    geoWhere(supabase.from("deliverables").select(geoCols("status, due_date", "collaborations!inner(brand_id, brand:profiles!brand_id!inner(country))", geo)).limit(10000), geo, "collaborations.brand.country", "collaborations.brand_id"),
  ]);
  const rows = (data ?? []) as unknown as DeliverableRow[];
  const people = await getProfilesMap(rows.flatMap((r) => [r.collaborations?.brand_id, r.collaborations?.creator_id]));
  const all = (statusRows ?? []) as { status: string; due_date: string | null }[];
  const overdue = all.filter((d) => d.due_date && d.due_date < today && ["pending", "revision_requested"].includes(d.status)).length;

  return (
    <div>
      <PageHeader title="Deliverables" />
      <div className="grid grid-4 mb-16">
        <MetricCard label="All Deliverables" value={all.length} icon="upload" />
        <MetricCard label="Awaiting Review" value={all.filter((d) => ["submitted", "under_review"].includes(d.status)).length} icon="eye" />
        <MetricCard label="Revision Requested" value={all.filter((d) => d.status === "revision_requested").length} icon="refresh" />
        <MetricCard label="Overdue" value={overdue} icon="clock" note="Past due, not yet submitted" />
      </div>

      <div className="table-wrap">
        <FilterBar
          basePath="/admin/deliverables"
          values={params}
          dates
          selects={[
            { name: "status", label: "Status", options: DELIVERABLE_STATUSES.map((s) => ({ value: s, label: humanize(s) })) },
            { name: "overdue", label: "Due", options: [{ value: "1", label: "Overdue only" }] },
          ]}
          right={<ExportCsvButton filename="brandgills-deliverables.csv" headers={["Type", "Status", "Due", "Brand", "Creator", "Updated"]} rows={rows.map((r) => [humanize(r.type), humanize(r.status), r.due_date ?? "", displayName(people.get(r.collaborations?.brand_id ?? "")), displayName(people.get(r.collaborations?.creator_id ?? "")), r.updated_at.slice(0, 10)])} />}
        />
        <DataTable<DeliverableRow>
          rows={rows}
          emptyTitle="No deliverables found"
          columns={[
            {
              label: "Deliverable",
              render: (r) => (
                <StackCell href={`/admin/collaborations/${r.collaboration_id}`} title={r.type} sub={<>{displayName(people.get(r.collaborations?.creator_id ?? ""))} for {displayName(people.get(r.collaborations?.brand_id ?? ""))}</>} />
              ),
            },
            { label: "Status", render: (r) => <StatusBadge tone={DELIVERABLE_STATUS_TONE[r.status] ?? "neutral"}>{humanize(r.status)}</StatusBadge> },
            {
              label: "Due",
              render: (r) => {
                if (!r.due_date) return "—";
                const late = r.due_date < today && ["pending", "revision_requested"].includes(r.status);
                return <span className={late ? "admin-amount-out" : undefined}>{fmtDate(r.due_date)}{late ? " · overdue" : ""}</span>;
              },
            },
            {
              label: "Submission",
              render: (r) =>
                r.submission_url ? (
                  <a className="link" href={r.submission_url} target="_blank" rel="noreferrer">
                    Open
                  </a>
                ) : (
                  "—"
                ),
            },
            { label: "Updated", render: (r) => fmtDate(r.updated_at), nowrap: true },
          ]}
        />
        <Pagination basePath="/admin/deliverables" values={params} page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
      </div>
    </div>
  );
}
