import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { Icon } from "@/components/icons/Icon";
import { StatusBadge } from "@/components/admin/AdminUi";
import { fmtDate } from "@/lib/format";
import { CMS_TYPES, type CmsEntry, type CmsType } from "@brandgills/shared";

const TYPE_META: Record<CmsType, { label: string; publicPath: (slug: string) => string }> = {
  page: { label: "Pages", publicPath: (slug) => `/p/${slug}` },
  faq: { label: "FAQs", publicPath: () => "/faq" },
  blog: { label: "Blog", publicPath: (slug) => `/blog/${slug}` },
};

export default async function AdminContentPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const params = await searchParams;
  const type: CmsType = CMS_TYPES.includes(params.type as CmsType) ? (params.type as CmsType) : "page";
  const supabase = await createClient();
  const { data } = await supabase
    .from("cms_entries")
    .select("*")
    .eq("type", type)
    .order(type === "blog" ? "created_at" : "sort_order", { ascending: type !== "blog" });
  const rows = (data ?? []) as CmsEntry[];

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
        <DataTable<CmsEntry>
          rows={rows}
          emptyTitle={`No ${TYPE_META[type].label.toLowerCase()} yet`}
          emptyDesc="Create one with the button above."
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
