import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { SectionCard } from "@/components/admin/AdminUi";
import { CmsEntryForm } from "@/components/admin/CmsEntryForm";
import { CMS_TYPES, type CmsType } from "@brandgills/shared";

const LABEL: Record<CmsType, string> = { page: "New Page", faq: "New FAQ", blog: "New Blog Post" };

export default async function AdminNewContentPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const params = await searchParams;
  const type: CmsType = CMS_TYPES.includes(params.type as CmsType) ? (params.type as CmsType) : "page";
  return (
    <div>
      <PageHeader
        title={LABEL[type]}
        actions={
          <Link href={`/admin/content?type=${type}`} className="btn btn-secondary btn-sm">
            <Icon name="chevronLeft" size={13} /> Back
          </Link>
        }
      />
      <SectionCard title={LABEL[type]}>
        <CmsEntryForm type={type} />
      </SectionCard>
    </div>
  );
}
