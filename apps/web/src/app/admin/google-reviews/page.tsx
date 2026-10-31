import Link from "next/link";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { PersonCell } from "@/components/ui/cells";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { PAGE_SIZE, displayName, getProfilesMap, pageFrom } from "@/lib/admin/data";
import { getLocationScope } from "@/lib/admin/location";
import { OWNER_JOIN, geoCols, geoPeople, geoWhere, idsInScope } from "@/lib/admin/geo-scope";
import { fmtDate } from "@/lib/format";

type Search = { status?: string; page?: string };

interface Row {
  profile_id: string;
  google_review_url?: string | null;
  review_qr_headline?: string | null;
  updated_at?: string | null;
}

// §4.19 (admin duties): which brands have set up their Google review link /
// QR poster. Replying to reviews needs the Google Business Profile API.
export default async function AdminGoogleReviewsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const page = pageFrom(params.page);
  // select("*") so the page works before migration 0045 adds the columns.
  const geo = await getLocationScope();
  const { data } = await geoWhere(createAdminClient().from("brand_profiles").select(geoCols("*", OWNER_JOIN, geo)).limit(10000), geo, "profiles.country", "profile_id");
  const all = (data ?? []) as Row[];
  const withLink = all.filter((r) => !!r.google_review_url);

  const filtered = params.status === "set" ? withLink : params.status === "missing" ? all.filter((r) => !r.google_review_url) : all;
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const people = await getProfilesMap(filtered.map((r) => r.profile_id));

  return (
    <div>
      <PageHeader title="Google Reviews" sub="Brands' Google review links and QR posters. Review replies and alerts arrive once the Google Business Profile API is connected." />

      <div className="grid grid-4 mb-16">
        <MetricCard label="Brands" value={String(all.length)} icon="building" />
        <MetricCard label="Review link set up" value={String(withLink.length)} icon="qr" note={all.length ? `${Math.round((withLink.length / all.length) * 100)}% of brands` : undefined} />
        <MetricCard label="Not set up yet" value={String(all.length - withLink.length)} icon="warning" />
        <MetricCard label="Google API" value="Not connected" icon="google" note="Needed for review replies & alerts" />
      </div>

      <div className="table-wrap">
        <FilterBar
          basePath="/admin/google-reviews"
          values={params}
          selects={[
            {
              name: "status",
              label: "Status",
              options: [
                { value: "set", label: "Link set up" },
                { value: "missing", label: "Not set up" },
              ],
            },
          ]}
          right={<ExportCsvButton filename="brandgills-google-reviews.csv" headers={["Brand", "Review link set up", "Review link"]} rows={filtered.map((r) => [displayName(people.get(r.profile_id)), r.google_review_url ? "Yes" : "No", r.google_review_url ?? ""])} />}
        />
        <DataTable<Row>
          rows={rows}
          emptyTitle="No brands"
          columns={[
            {
              label: "Brand",
              render: (r) => (
                <PersonCell href={`/admin/users/${r.profile_id}`} name={displayName(people.get(r.profile_id))} avatarUrl={people.get(r.profile_id)?.avatar_url} />
              ),
            },
            { label: "Status", render: (r) => (r.google_review_url ? <StatusBadge tone="success">Set up</StatusBadge> : <StatusBadge tone="neutral">Not set up</StatusBadge>) },
            { label: "Poster headline", render: (r) => r.review_qr_headline || "—" },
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
            { label: "Updated", render: (r) => (r.updated_at ? fmtDate(r.updated_at) : "—"), nowrap: true },
          ]}
        />
        <Pagination basePath="/admin/google-reviews" values={params} page={page} pageSize={PAGE_SIZE} total={filtered.length} />
      </div>
    </div>
  );
}
