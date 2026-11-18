import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { Icon } from "@/components/icons/Icon";
import { FilterBar, StatusBadge } from "@/components/admin/AdminUi";
import { dateRange } from "@/lib/admin/data";
import { fmtDate } from "@/lib/format";
import { CMS_TYPES, type CmsEntry, type CmsType } from "@brandgills/shared";

const TYPE_META: Record<CmsType, { label: string; publicPath: (slug: string) => string }> = {
  page: { label: "Pages", publicPath: (slug) => `/p/${slug}` },
  faq: { label: "FAQs", publicPath: () => "/faq" },
  blog: { label: "Blog", publicPath: (slug) => `/blog/${slug}` },
};

type Search = { type?: string; q?: string; status?: string; from?: string; to?: string; range?: string };

export default async function AdminContentPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const type: CmsType = CMS_TYPES.includes(params.type as CmsType) ? (params.type as CmsType) : "page";
  const supabase = await createClient();
  const { data } = await supabase
    .from("cms_entries")
    .select("*")
    .eq("type", type)
    .order(type === "blog" ? "created_at" : "sort_order", { ascending: type !== "blog" });
  const all = (data ?? []) as CmsEntry[];
  // Filters: title / address, published or draft, updated between two dates.
  const q = (params.q ?? "").trim().toLowerCase();
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const rows = all.filter((r) => {
    if (q && !`${r.title} ${r.slug}`.toLowerCase().includes(q)) return false;
    if (params.status === "published" && !r.published) return false;
    if (params.status === "draft" && r.published) return false;
    if (fromIso && r.updated_at < fromIso) return false;
    if (toIso && r.updated_at > toIso) return false;
    return true;
  });

  return (
    <div>
      <PageHeader
        title="Website Content"
        actions={
          <Link href={`/admin/content/new?type=${type}`} className="btn btn-gold">
            <Icon name="plus" size={15} /> New {type === "faq" ? "FAQ" : type === "blog" ? "post" : "page"}
          </Link>
        }
      />
      <div className="tabs">
        {CMS_TYPES.map((t) => (
          <Link key={t} href={`/admin/content?type=${t}`} className={`tab-item${t === type ? " active" : ""}`}>
            {TYPE_META[t].label}
          </Link>
        ))}
      </div>

      <div className="table-wrap">
        <FilterBar
          basePath="/admin/content"
          values={{ q: params.q, status: params.status, from: params.from, to: params.to, range: params.range }}
          hidden={{ type }}
          search={{ placeholder: type === "faq" ? "Search questions" : "Search title or address" }}
          selects={[
            {
              name: "status",
              label: "Status",
              options: [
                { value: "published", label: "Published" },
                { value: "draft", label: "Draft" },
              ],
            },
          ]}
          dates
          right={<span className="text-xs text-muted">{rows.length === all.length ? `${all.length} total` : `${rows.length} of ${all.length}`}</span>}
        />
        <DataTable<CmsEntry>
          rows={rows}
          emptyTitle={all.length ? "Nothing matches these filters" : `No ${TYPE_META[type].label.toLowerCase()} yet`}
          emptyDesc={all.length ? "Change or clear the filters." : "Create one with the button above."}
          columns={[
            {
              label: type === "faq" ? "Question" : "Title",
              render: (r) => (
                <Link className="admin-user-cell" href={`/admin/content/${r.id}`}>
                  <span className="cell-primary">{r.title}</span>
                  <span className="text-xs text-muted">{TYPE_META[type].publicPath(r.slug)}</span>
                </Link>
              ),
            },
            { label: "Status", render: (r) => <StatusBadge tone={r.published ? "success" : "neutral"}>{r.published ? "Published" : "Draft"}</StatusBadge> },
            { label: "Updated", render: (r) => fmtDate(r.updated_at), nowrap: true },
            {
              label: "",
              render: (r) => (
                <div style={{ display: "flex", gap: 6 }}>
                  <Link href={`/admin/content/${r.id}`} className="btn btn-secondary btn-sm">
                    Edit
                  </Link>
                  {r.published && (
                    <a href={TYPE_META[type].publicPath(r.slug)} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
                      <Icon name="external" size={13} /> View
                    </a>
                  )}
                </div>
              ),
            },
          ]}
        />
      </div>
    </div>
  );
}
