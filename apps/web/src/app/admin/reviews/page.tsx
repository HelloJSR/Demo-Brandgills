import Link from "next/link";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { DataTable } from "@/components/ui/DataTable";
import { ActionForm } from "@/components/admin/ActionForm";
import { FilterBar, Pagination, SectionCard } from "@/components/admin/AdminUi";
import { PAGE_SIZE, displayName, getProfilesMap, pageFrom } from "@/lib/admin/data";
import { getLocationScope } from "@/lib/admin/location";
import { OWNER_JOIN, geoCols, geoPeople, geoWhere, idsInScope } from "@/lib/admin/geo-scope";
import { fmtDate } from "@/lib/format";
import { removeReview, setFeatured } from "./actions";

type Search = { rating?: string; page?: string };

interface ReviewRow {
  id: string;
  reviewer_id: string;
  reviewee_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
}

// Ratings moderation + featured creators (§4.3, §4.15: "Administrator —
// monitor ratings, featured creators, and profile quality").
export default async function AdminReviewsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const page = pageFrom(params.page);
  const supabase = await createClient();
  const geo = await getLocationScope();
  const REVIEWEE = "reviewee:profiles!reviewee_id!inner(country)";

  let query = supabase
    .from("reviews")
    .select(geoCols("id, reviewer_id, reviewee_id, rating, comment, created_at", REVIEWEE, geo), { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (params.rating === "low") query = query.lte("rating", 2);
  if (params.rating === "high") query = query.gte("rating", 4);
  query = geoWhere(query, geo, "reviewee.country", "reviewee_id");

  const [{ data, count }, { data: allRatings }, { data: featured }] = await Promise.all([
    query,
    geoWhere(supabase.from("reviews").select(geoCols("reviewee_id, rating", REVIEWEE, geo)).limit(10000), geo, "reviewee.country", "reviewee_id"),
    geoWhere(supabase.from("creator_profiles").select(geoCols("profile_id, verified, location", OWNER_JOIN, geo)).eq("featured", true), geo, "profiles.country", "profile_id"),
  ]);
  const rows = (data ?? []) as ReviewRow[];
  const ratings = (allRatings ?? []) as { reviewee_id: string; rating: number }[];
  const featuredRows = (featured ?? []) as { profile_id: string; verified: boolean; location: string | null }[];

  // Feature candidates: best-rated creators with at least 2 reviews who
  // aren't featured yet.
  const agg = new Map<string, { sum: number; n: number }>();
  for (const r of ratings) {
    const a = agg.get(r.reviewee_id) ?? { sum: 0, n: 0 };
    a.sum += Number(r.rating);
    a.n += 1;
    agg.set(r.reviewee_id, a);
  }
  const featuredIds = new Set(featuredRows.map((f) => f.profile_id));
  const people = await getProfilesMap([...rows.flatMap((r) => [r.reviewer_id, r.reviewee_id]), ...featuredRows.map((f) => f.profile_id), ...agg.keys()]);
  const candidates = Array.from(agg.entries())
    .filter(([id, a]) => a.n >= 2 && !featuredIds.has(id) && people.get(id)?.account_type === "creator")
    .map(([id, a]) => ({ id, avg: a.sum / a.n, n: a.n }))
    .sort((x, y) => y.avg - x.avg || y.n - x.n)
    .slice(0, 8);

  const avg = ratings.length ? ratings.reduce((s, r) => s + Number(r.rating), 0) / ratings.length : 0;

  return (
    <div>
      <PageHeader title="Ratings & Featured" />
      <div className="grid grid-4 mb-16">
        <MetricCard label="Total Reviews" value={ratings.length} icon="star" />
        <MetricCard label="Average Rating" value={ratings.length ? avg.toFixed(2) : "—"} icon="trendUp" />
        <MetricCard label="Low Ratings (≤2)" value={ratings.filter((r) => r.rating <= 2).length} icon="warning" />
        <MetricCard label="Featured Creators" value={featuredRows.length} icon="flag" />
      </div>

      <div className="admin-two-col admin-two-col-wide-left">
        <div className="table-wrap">
          <FilterBar
            basePath="/admin/reviews"
            values={params}
            selects={[
              {
                name: "rating",
                label: "Rating",
                options: [
                  { value: "low", label: "Low (1–2★)" },
                  { value: "high", label: "High (4–5★)" },
                ],
              },
            ]}
            right={<ExportCsvButton filename="brandgills-reviews.csv" headers={["Date", "Reviewer", "Reviewed", "Rating", "Comment"]} rows={rows.map((r) => [r.created_at.slice(0, 10), displayName(people.get(r.reviewer_id)), displayName(people.get(r.reviewee_id)), Number(r.rating), r.comment ?? ""])} />}
          />
          <DataTable<ReviewRow>
            rows={rows}
            emptyTitle="No reviews yet"
            columns={[
              {
                label: "Review",
                render: (r) => (
                  <div className="admin-review-cell">
                    <span className="admin-stars">{"★".repeat(Math.round(r.rating))}{"☆".repeat(5 - Math.round(r.rating))}</span>
                    <span className="text-sm">{r.comment || <span className="text-muted">No comment</span>}</span>
                  </div>
                ),
              },
              {
                label: "From → To",
                render: (r) => (
                  <span className="text-xs">
                    <Link className="link" href={`/admin/users/${r.reviewer_id}`}>
                      {displayName(people.get(r.reviewer_id))}
                    </Link>{" "}
                    →{" "}
                    <Link className="link" href={`/admin/users/${r.reviewee_id}`}>
                      {displayName(people.get(r.reviewee_id))}
                    </Link>
                  </span>
                ),
              },
              { label: "Date", render: (r) => fmtDate(r.created_at), nowrap: true },
              {
                label: "",
                render: (r) => (
                  <ActionForm action={removeReview.bind(null, r.id)} submitLabel="Remove" submitClassName="btn btn-outline-danger btn-sm" confirmMessage="Remove this review permanently?" inline>
                    <input name="reason" placeholder="Reason" className="admin-input-sm" />
                  </ActionForm>
                ),
              },
            ]}
          />
          <Pagination basePath="/admin/reviews" values={params} page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
        </div>

        <div>
          <SectionCard
            title="Featured Creators"
            actions={
              <Link href="/admin/featured" className="btn btn-secondary btn-sm">
                Manage order & brands
              </Link>
            }
          >
            {featuredRows.length === 0 ? (
              <div className="text-sm text-muted">No featured creators yet.</div>
            ) : (
              featuredRows.map((f) => (
                <div className="partner-row" key={f.profile_id}>
                  <div>
                    <Link className="pr-name link" href={`/admin/users/${f.profile_id}`}>
                      {displayName(people.get(f.profile_id))}
                    </Link>
                    <div className="text-xs text-muted">
                      {f.verified ? "Verified · " : ""}
                      {f.location || "—"}
                    </div>
                  </div>
                  <ActionForm action={setFeatured.bind(null, f.profile_id, false)} submitLabel="Unfeature" submitClassName="btn btn-ghost btn-sm" inline />
                </div>
              ))
            )}
          </SectionCard>
          <SectionCard title="Suggested to Feature">
            <p className="text-xs text-muted mb-12">Highest-rated creators with 2+ reviews.</p>
            {candidates.length === 0 ? (
              <div className="text-sm text-muted">No candidates yet.</div>
            ) : (
              candidates.map((c) => (
                <div className="partner-row" key={c.id}>
                  <div>
                    <Link className="pr-name link" href={`/admin/users/${c.id}`}>
                      {displayName(people.get(c.id))}
                    </Link>
                    <div className="text-xs text-muted">
                      {c.avg.toFixed(1)}★ · {c.n} reviews
                    </div>
                  </div>
                  <ActionForm action={setFeatured.bind(null, c.id, true)} submitLabel="Feature" submitClassName="btn btn-secondary btn-sm" inline />
                </div>
              ))
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
