import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { ActionForm } from "@/components/admin/ActionForm";
import { SectionCard } from "@/components/admin/AdminUi";
import { CmsEntryForm } from "@/components/admin/CmsEntryForm";
import { isUuid } from "@/lib/admin/data";
import type { CmsEntry } from "@brandgills/shared";
import { deleteCmsEntry } from "../actions";

export default async function AdminEditContentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("cms_entries").select("*").eq("id", id).maybeSingle<CmsEntry>();
  if (!data) notFound();

  const publicPath = data.type === "page" ? `/p/${data.slug}` : data.type === "faq" ? "/faq" : `/blog/${data.slug}`;

  return (
    <div>
      <PageHeader
        title={data.title}
        actions={
          <>
            {data.published && (
              <a href={publicPath} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                <Icon name="external" size={13} /> View live
              </a>
            )}
            <Link href={`/admin/content?type=${data.type}`} className="btn btn-secondary btn-sm">
              <Icon name="chevronLeft" size={13} /> Back
            </Link>
          </>
        }
      />
      <SectionCard title={`Edit ${data.type === "faq" ? "FAQ" : data.type === "blog" ? "post" : "page"}`}>
        <CmsEntryForm type={data.type} entry={data} />
      </SectionCard>
      <SectionCard title="Delete">
        <ActionForm
          action={deleteCmsEntry.bind(null, id)}
          submitLabel="Delete permanently"
          submitClassName="btn btn-outline-danger btn-sm"
          confirmMessage="Delete this entry permanently? Unpublishing (untick Published) keeps it as a draft instead."
        />
      </SectionCard>
    </div>
  );
}
