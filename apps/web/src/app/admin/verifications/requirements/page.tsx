import Link from "next/link";
import { getPlatformSettings } from "@/lib/platform-settings";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { VerificationRequirementsEditor } from "@/components/admin/VerificationRequirementsEditor";
import { saveVerificationDocs } from "../actions";
import type { VerificationAudience } from "@brandgills/shared";

// Which documents creators / brands must upload, per country.
export default async function VerificationRequirementsPage({ searchParams }: { searchParams: Promise<{ for?: string }> }) {
  const { for: forParam } = await searchParams;
  const audience: VerificationAudience = forParam === "brand" ? "brand" : "creator";
  const settings = await getPlatformSettings();

  return (
    <div className="vr-page">
      <div className="breadcrumb">
        <Link className="bc-link" href="/admin/verifications">
          Verifications
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Document requirements</span>
      </div>
      <PageHeader
        title="Document requirements"
        sub="Set the documents each country needs. Creators see their list under Profile → Verification; brands see theirs while pending approval and under Profile → Documents."
      />
      <div className="tabs mb-16">
        <Link href="/admin/verifications/requirements" className={`tab-item${audience === "creator" ? " active" : ""}`}>
          <Icon name="creators" size={13} /> Creators
        </Link>
        <Link href="/admin/verifications/requirements?for=brand" className={`tab-item${audience === "brand" ? " active" : ""}`}>
          <Icon name="building" size={13} /> Brands &amp; agencies
        </Link>
      </div>
      <VerificationRequirementsEditor key={audience} initial={settings.verification[audience]} action={saveVerificationDocs.bind(null, audience)} />
    </div>
  );
}
