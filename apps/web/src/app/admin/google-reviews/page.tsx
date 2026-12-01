import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { PersonCell } from "@/components/ui/cells";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { PAGE_SIZE, displayName, getProfilesMap, pageFrom } from "@/lib/admin/data";
import { getLocationScope } from "@/lib/admin/location";
import { OWNER_JOIN, geoCols, geoWhere } from "@/lib/admin/geo-scope";
import { googleConfigured } from "@/lib/google-reviews/google";
import { fmtDate } from "@/lib/format";

type Search = { status?: string; page?: string };

interface Row {
  profile_id: string;
  google_review_url?: string | null;
  updated_at?: string | null;
}
interface Conn {
  brand_id: string;
  google_email: string | null;
  status: "connected" | "expired" | "disconnected";
  last_sync_at: string | null;
  last_error: string | null;
}

// §4.19 (admin duties): which brands use Google Reviews: Google connection,
// locations, reviews waiting for a reply, and the review link / QR.
export default async function AdminGoogleReviewsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const page = pageFrom(params.page);
  const admin = createAdminClient();
  const geo = await getLocationScope();
  // select("*") so the page works before migration 0045 adds the columns.
  const [{ data }, connRes, locRes] = await Promise.all([
    geoWhere(admin.from("brand_profiles").select(geoCols("*", OWNER_JOIN, geo)).limit(10000), geo, "profiles.country", "profile_id"),
    admin.from("gr_connections").select("brand_id, google_email, status, last_sync_at, last_error").limit(10000),
    admin.from("gr_locations").select("brand_id").limit(50000),
  ]);
  const migrated = !connRes.error;
  const all = (data ?? []) as Row[];
  const conns = new Map(((connRes.data ?? []) as Conn[]).map((c) => [c.brand_id, c]));
  const locCount = new Map<string, number>();
  for (const l of (locRes.data ?? []) as { brand_id: string }[]) locCount.set(l.brand_id, (locCount.get(l.brand_id) ?? 0) + 1);
  const isConnected = (id: string) => conns.get(id)?.status === "connected";
  const usesIt = (r: Row) => isConnected(r.profile_id) || (locCount.get(r.profile_id) ?? 0) > 0 || !!r.google_review_url;

  const filtered =
    params.status === "connected"
      ? all.filter((r) => isConnected(r.profile_id))
      : params.status === "problem"
        ? all.filter((r) => conns.get(r.profile_id)?.status === "expired" || !!conns.get(r.profile_id)?.last_error)
        : params.status === "missing"
          ? all.filter((r) => !usesIt(r))
          : all;
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const people = await getProfilesMap(filtered.map((r) => r.profile_id));

  // Reviews and replies waiting, for the brands on this page only.
  const counts = new Map<string, { total: number; waiting: number }>();
  if (migrated)
    await Promise.all(
      rows.map(async (r) => {
        const [t, w] = await Promise.all([
          admin.from("gr_reviews").select("id", { count: "exact", head: true }).eq("brand_id", r.profile_id),
          admin.from("gr_reviews").select("id", { count: "exact", head: true }).eq("brand_id", r.profile_id).is("reply", null),
        ]);
        counts.set(r.profile_id, { total: t.count ?? 0, waiting: w.count ?? 0 });
      }),
    );
  const connectedCount = all.filter((r) => isConnected(r.profile_id)).length;
  const locations = all.reduce((a, r) => a + (locCount.get(r.profile_id) ?? 0), 0);
  const api = googleConfigured();

  return (
    <div>
      <PageHeader title="Google Reviews" sub="Which brands use Google Reviews: Google connection, locations and reviews waiting for a reply." />

      <div className="grid grid-4 mb-16">
        <MetricCard label="Brands using it" value={String(all.filter(usesIt).length)} icon="building" note={`of ${all.length} brands`} />
        <MetricCard label="Connected to Google" value={String(connectedCount)} icon="google" />
        <MetricCard label="Locations" value={String(locations)} icon="qr" note="Each has its own review QR" />
        <MetricCard label="Google API" value={api ? "Switched on" : "Not set up"} icon={api ? "checkCircle" : "warning"} note={api ? "Brands can connect" : "Add GOOGLE_BUSINESS_CLIENT_ID / SECRET"} />
      </div>
      {!migrated && <p className="text-sm text-muted mb-16">Run migration 0092_google_reviews.sql in Supabase to see Google connections, locations and reviews here.</p>}

      <div className="table-wrap">
        <FilterBar
          basePath="/admin/google-reviews"
          values={params}
          selects={[
            {
              name: "status",
              label: "Status",
              options: [
                { value: "connected", label: "Connected to Google" },
                { value: "problem", label: "Sign-in expired / error" },
                { value: "missing", label: "Not using it" },
              ],
            },
          ]}
          right={
            <ExportCsvButton
              filename="brandgills-google-reviews.csv"
              headers={["Brand", "Google", "Google account", "Locations", "Review link"]}
              rows={filtered.map((r) => [displayName(people.get(r.profile_id)), conns.get(r.profile_id)?.status ?? "not connected", conns.get(r.profile_id)?.google_email ?? "", String(locCount.get(r.profile_id) ?? 0), r.google_review_url ?? ""])}
            />
          }
        />
        <DataTable<Row>
          rows={rows}
          emptyTitle="No brands"
          columns={[
            {
              label: "Brand",
              render: (r) => <PersonCell href={`/admin/users/${r.profile_id}`} name={displayName(people.get(r.profile_id))} avatarUrl={people.get(r.profile_id)?.avatar_url} />,
            },
            {
              label: "Google",
              render: (r) => {
                const c = conns.get(r.profile_id);
                if (!c) return <StatusBadge tone="neutral">Not connected</StatusBadge>;
                if (c.status === "connected") return c.last_error ? <StatusBadge tone="warning">Sync error</StatusBadge> : <StatusBadge tone="success">Connected</StatusBadge>;
                return c.status === "expired" ? <StatusBadge tone="danger">Sign-in expired</StatusBadge> : <StatusBadge tone="neutral">Disconnected</StatusBadge>;
              },
            },
            { label: "Locations", render: (r) => String(locCount.get(r.profile_id) ?? 0) },
            { label: "Reviews", render: (r) => (counts.get(r.profile_id)?.total ?? 0).toLocaleString("en-US") },
            { label: "Waiting for reply", render: (r) => (counts.get(r.profile_id)?.waiting ?? 0).toLocaleString("en-US") },
            { label: "Last sync", render: (r) => (conns.get(r.profile_id)?.last_sync_at ? fmtDate(conns.get(r.profile_id)!.last_sync_at!) : "—"), nowrap: true },
            {
              label: "Review link",
              render: (r) =>
                r.google_review_url ? (
                  <a className="link" href={r.google_review_url} target="_blank" rel="noreferrer noopener">
                    Open
                  </a>
                ) : (
                  "—"
                ),
            },
          ]}
        />
        <Pagination basePath="/admin/google-reviews" values={params} page={page} pageSize={PAGE_SIZE} total={filtered.length} />
      </div>
    </div>
  );
}
