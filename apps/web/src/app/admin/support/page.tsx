import Link from "next/link";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { StackCell } from "@/components/ui/cells";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { PAGE_SIZE, displayName, getProfilesMap, humanize, pageFrom, dateRange } from "@/lib/admin/data";
import { SUPPORT_PRIORITY_TONE, SUPPORT_STATUS_TONE } from "@/lib/admin/status";
import { ROLE_LABEL } from "@/lib/nav-config";
import { fmtRelativeTime } from "@/lib/format";
import { SUPPORT_CATEGORIES, SUPPORT_PRIORITIES, SUPPORT_STATUSES, type SupportTicket } from "@brandgills/shared";
import { getLocationScope } from "@/lib/admin/location";
import { OWNER_JOIN, geoCols, geoPeople, geoWhere } from "@/lib/admin/geo-scope";

type Search = { status?: string; category?: string; priority?: string; waiting?: string; from?: string; to?: string; range?: string; page?: string };

export default async function AdminSupportPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const page = pageFrom(params.page);
  const supabase = await createClient();
  const geo = await getLocationScope();
  const OWNER = "owner:profiles!profile_id!inner(country)";

  let query = supabase
    .from("support_tickets")
    .select(geoCols("*", OWNER, geo), { count: "exact" })
    .order("updated_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (params.status && (SUPPORT_STATUSES as readonly string[]).includes(params.status)) query = query.eq("status", params.status);
  if (params.category && (SUPPORT_CATEGORIES as readonly string[]).includes(params.category)) query = query.eq("category", params.category);
  if (params.priority && (SUPPORT_PRIORITIES as readonly string[]).includes(params.priority)) query = query.eq("priority", params.priority);
  if (params.waiting === "1") query = query.eq("last_reply_by_staff", false).in("status", ["open", "in_progress"]);
  const { fromIso, toIso } = dateRange(params.from, params.to);
  if (fromIso) query = query.gte("created_at", fromIso);
  if (toIso) query = query.lte("created_at", toIso);
  query = geoWhere(query, geo, "owner.country", "profile_id");

  const [{ data, count }, { data: all }] = await Promise.all([
    query,
    geoWhere(supabase.from("support_tickets").select(geoCols("status, category, last_reply_by_staff", OWNER, geo)).limit(10000), geo, "owner.country", "profile_id"),
  ]);
  const rows = (data ?? []) as SupportTicket[];
  const people = await getProfilesMap(rows.map((r) => r.profile_id));
  const stats = (all ?? []) as { status: string; category: string; last_reply_by_staff: boolean }[];
  const open = stats.filter((t) => t.status === "open" || t.status === "in_progress");

  return (
    <div>
      <PageHeader title="Support Desk" />
      <div className="grid grid-4 mb-16">
        <MetricCard label="Open Tickets" value={open.length} icon="chat" />
        <MetricCard label="Awaiting Our Reply" value={open.filter((t) => !t.last_reply_by_staff).length} icon="clock" />
        <MetricCard label="Open Disputes" value={open.filter((t) => t.category === "dispute").length} icon="warning" />
        <MetricCard label="Resolved" value={stats.filter((t) => t.status === "resolved" || t.status === "closed").length} icon="checkCircle" />
      </div>

      <div className="table-wrap">
        <FilterBar
          basePath="/admin/support"
          values={params}
          dates
          selects={[
            { name: "status", label: "Status", options: SUPPORT_STATUSES.map((s) => ({ value: s, label: humanize(s) })) },
            { name: "category", label: "Category", options: SUPPORT_CATEGORIES.map((c) => ({ value: c, label: humanize(c) })) },
            { name: "priority", label: "Priority", options: SUPPORT_PRIORITIES.map((p) => ({ value: p, label: humanize(p) })) },
          ]}
          right={<ExportCsvButton filename="brandgills-support-tickets.csv" headers={["Opened", "Subject", "User", "Category", "Priority", "Status", "Last reply"]} rows={rows.map((t) => [t.created_at.slice(0, 10), t.subject, displayName(people.get(t.profile_id)), humanize(t.category), humanize(t.priority), humanize(t.status), t.last_reply_by_staff ? "Support" : "User"])} />}
        />
        <DataTable<SupportTicket>
          rows={rows}
          emptyTitle="No tickets"
          columns={[
            {
              label: "Ticket",
              render: (t) => (
                <StackCell href={`/admin/support/${t.id}`} title={t.subject} sub={<>{displayName(people.get(t.profile_id))}
                    {people.get(t.profile_id) ? ` · ${ROLE_LABEL[people.get(t.profile_id)!.account_type]}` : ""}</>} />
              ),
            },
            { label: "Category", render: (t) => humanize(t.category) },
            { label: "Priority", render: (t) => <StatusBadge tone={SUPPORT_PRIORITY_TONE[t.priority]}>{humanize(t.priority)}</StatusBadge> },
            { label: "Status", render: (t) => <StatusBadge tone={SUPPORT_STATUS_TONE[t.status]}>{humanize(t.status)}</StatusBadge> },
            {
              label: "Last reply",
              render: (t) => (
                <span className={!t.last_reply_by_staff && (t.status === "open" || t.status === "in_progress") ? "admin-amount-out" : undefined}>
                  {t.last_reply_by_staff ? "Support" : "User"} · {fmtRelativeTime(t.updated_at)}
                </span>
              ),
            },
          ]}
        />
        <Pagination basePath="/admin/support" values={params} page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
      </div>
    </div>
  );
}
