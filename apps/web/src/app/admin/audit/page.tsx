import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { DateCell, PersonCell } from "@/components/ui/cells";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { FilterBar, Pagination } from "@/components/admin/AdminUi";
import { PAGE_SIZE, dateRange, displayName, getProfilesMap, humanize, pageFrom } from "@/lib/admin/data";
import { getLocationScope } from "@/lib/admin/location";
import { OWNER_JOIN, geoCols, geoPeople, geoWhere, idsInScope } from "@/lib/admin/geo-scope";
import { ROLE_LABEL } from "@/lib/nav-config";
import { fmtDateTime } from "@/lib/format";
import { getAdminMoney } from "@/lib/admin/money";

type Search = { tab?: string; area?: string; from?: string; to?: string; page?: string };

const AREAS = ["user", "creator", "wallet", "credits", "membership", "campaign", "collaboration", "payout", "settings", "credit_package", "membership_plan", "announcement", "content", "support", "sales", "review"];

interface AuditRow {
  id: string;
  admin_id: string;
  action: string;
  target_user_id: string | null;
  entity_type: string | null;
  entity_id: string | null;
  notes: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

interface ActivityItem {
  at: string;
  who: string | null;
  what: string;
  detail: string;
  href?: string;
}

// Audit trail (§4.18 "Maintain a complete audit trail of administrative
// actions, user activities, system events, and platform changes"; §9
// Activity Monitoring).
export default async function AdminAuditPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { fmtAdmin } = await getAdminMoney();
  const params = await searchParams;
  const tab = params.tab === "activity" ? "activity" : "admin";
  const page = pageFrom(params.page);
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const supabase = await createClient();
  const geo = await getLocationScope();

  const tabs = (
    <div className="tabs">
      <Link href="/admin/audit" className={`tab-item${tab === "admin" ? " active" : ""}`}>
        Admin actions
      </Link>
      <Link href="/admin/audit?tab=activity" className={`tab-item${tab === "activity" ? " active" : ""}`}>
        Platform activity
      </Link>
    </div>
  );

  if (tab === "activity") {
    const within = <T extends { gte: (c: string, v: string) => T; lte: (c: string, v: string) => T }>(q: T): T => {
      let out = q;
      if (fromIso) out = out.gte("created_at", fromIso);
      if (toIso) out = out.lte("created_at", toIso);
      return out;
    };
    const [{ data: signups }, { data: campaigns }, { data: collabs }, { data: wallet }, { data: creditTx }] = await Promise.all([
      geoPeople(within(supabase.from("profiles").select("id, account_type, created_at")).order("created_at", { ascending: false }).limit(40), geo),
      geoWhere(within(supabase.from("campaigns").select(geoCols("id, brand_id, title, created_at", OWNER_JOIN, geo))).order("created_at", { ascending: false }).limit(40), geo, "profiles.country", "brand_id"),
      geoWhere(within(supabase.from("collaborations").select(geoCols("id, brand_id, creator_id, amount, created_at", "brand:profiles!brand_id!inner(country)", geo))).order("created_at", { ascending: false }).limit(40), geo, "brand.country", "brand_id"),
      geoWhere(within(supabase.from("wallet_transactions").select(geoCols("id, profile_id, type, amount, direction, created_at", OWNER_JOIN, geo))).order("created_at", { ascending: false }).limit(40), geo, "profiles.country", "profile_id"),
      geoWhere(within(supabase.from("credit_transactions").select(geoCols("id, profile_id, type, amount, direction, created_at", OWNER_JOIN, geo))).order("created_at", { ascending: false }).limit(40), geo, "profiles.country", "profile_id"),
    ]);

    const items: ActivityItem[] = [
      ...((signups ?? []) as { id: string; account_type: string; created_at: string }[]).map((s) => ({
        at: s.created_at,
        who: s.id,
        what: "Registered",
        detail: ROLE_LABEL[s.account_type as keyof typeof ROLE_LABEL] ?? s.account_type,
        href: `/admin/users/${s.id}`,
      })),
      ...((campaigns ?? []) as { id: string; brand_id: string; title: string; created_at: string }[]).map((c) => ({
        at: c.created_at,
        who: c.brand_id,
        what: "Created campaign",
        detail: c.title,
        href: `/admin/campaigns/${c.id}`,
      })),
      ...((collabs ?? []) as { id: string; brand_id: string; creator_id: string; amount: number | null; created_at: string }[]).map((c) => ({
        at: c.created_at,
        who: c.brand_id,
        what: "Started collaboration",
        detail: fmtAdmin(Number(c.amount ?? 0)),
        href: `/admin/collaborations/${c.id}`,
      })),
      ...((wallet ?? []) as { id: string; profile_id: string; type: string; amount: number; direction: string; created_at: string }[]).map((w) => ({
        at: w.created_at,
        who: w.profile_id,
        what: `Wallet · ${humanize(w.type)}`,
        detail: `${w.direction === "credit" ? "+" : "−"}${fmtAdmin(Number(w.amount))}`,
      })),
      ...((creditTx ?? []) as { id: string; profile_id: string; type: string; amount: number; direction: string; created_at: string }[]).map((c) => ({
        at: c.created_at,
        who: c.profile_id,
        what: `Credits · ${humanize(c.type)}`,
        detail: `${c.direction === "credit" ? "+" : "−"}${c.amount} credits`,
      })),
    ]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 100);
    const people = await getProfilesMap(items.map((i) => i.who));

    return (
      <div>
        <PageHeader title="Audit Log" />
        {tabs}
        <div className="table-wrap">
          <FilterBar basePath="/admin/audit" values={params} hidden={{ tab: "activity" }} dates />
          <DataTable<ActivityItem>
            rows={items}
            emptyTitle="No activity in this period"
            columns={[
              { label: "When", render: (i) => <DateCell value={i.at} />, nowrap: true },
              {
                label: "User",
                render: (i) =>
                  i.who ? (
                    <PersonCell href={`/admin/users/${i.who}`} name={displayName(people.get(i.who))} avatarUrl={people.get(i.who)?.avatar_url} />
                  ) : (
                    "—"
                  ),
              },
              { label: "Event", render: (i) => (i.href ? <Link className="link" href={i.href}>{i.what}</Link> : i.what) },
              { label: "Detail", render: (i) => i.detail },
            ]}
          />
        </div>
      </div>
    );
  }

  let query = supabase
    .from("admin_audit_log")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (params.area && AREAS.includes(params.area)) query = query.like("action", `${params.area}.%`);
  if (fromIso) query = query.gte("created_at", fromIso);
  if (toIso) query = query.lte("created_at", toIso);
  // Admin actions: only those on people from the picked place.
  const inPlace = await idsInScope(geo);
  if (inPlace) query = query.in("target_user_id", inPlace);
  const { data, count } = await query;
  const rows = (data ?? []) as AuditRow[];
  const people = await getProfilesMap(rows.flatMap((r) => [r.admin_id, r.target_user_id]));

  return (
    <div>
      <PageHeader title="Audit Log" />
      {tabs}
      <div className="table-wrap">
        <FilterBar
          basePath="/admin/audit"
          values={params}
          dates
          selects={[{ name: "area", label: "Area", options: AREAS.map((a) => ({ value: a, label: humanize(a) })) }]}
          right={
            <ExportCsvButton
              filename="brandgills-audit-log.csv"
              headers={["When", "Admin", "Action", "Target user", "Record", "Notes", "Details"]}
              rows={rows.map((r) => [
                fmtDateTime(r.created_at),
                displayName(people.get(r.admin_id)),
                r.action,
                r.target_user_id ? displayName(people.get(r.target_user_id)) : "",
                [r.entity_type, r.entity_id].filter(Boolean).join(":"),
                r.notes ?? "",
                JSON.stringify(r.metadata ?? {}),
              ])}
            />
          }
        />
        <DataTable<AuditRow>
          rows={rows}
          emptyTitle="No admin actions recorded"
          columns={[
            { label: "When", render: (r) => <DateCell value={r.created_at} />, nowrap: true },
            { label: "Admin", render: (r) => <PersonCell name={displayName(people.get(r.admin_id))} avatarUrl={people.get(r.admin_id)?.avatar_url} /> },
            { label: "Action", render: (r) => <code className="admin-code">{r.action}</code> },
            {
              label: "Target",
              render: (r) =>
                r.target_user_id ? (
                  <PersonCell href={`/admin/users/${r.target_user_id}`} name={displayName(people.get(r.target_user_id))} avatarUrl={people.get(r.target_user_id)?.avatar_url} />
                ) : (
                  humanize(r.entity_type)
                ),
            },
            { label: "Notes", render: (r) => r.notes || <span className="text-muted">—</span> },
          ]}
        />
        <Pagination basePath="/admin/audit" values={params} page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
      </div>
    </div>
  );
}
