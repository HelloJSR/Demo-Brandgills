import Link from "next/link";
import { notFound } from "next/navigation";
import { getPlatformSettings } from "@/lib/platform-settings";
import { Icon } from "@/components/icons/Icon";
import { VerificationRequirementsEditor } from "@/components/admin/VerificationRequirementsEditor";
import { saveVerificationDocs } from "../../actions";
import type { VerificationAudience } from "@brandgills/shared";

const AUDIENCES: Record<string, VerificationAudience> = { creators: "creator", brands: "brand" };

// Which documents each side of the platform must submit, country by country.
export default async function VerificationRequirementsPage({ params }: { params: Promise<{ audience: string }> }) {
  const { audience: slug } = await params;
  const audience = AUDIENCES[slug];
  if (!audience) notFound();
  const settings = await getPlatformSettings();

  return (
    <div className="dr-page">
      <div className="breadcrumb">
        <Link className="bc-link" href="/admin/verifications">
          Verifications
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Document requirements</span>
        <Icon name="chevronRight" size={11} />
        <span>{audience === "brand" ? "Brand / Agency" : "Creator"}</span>
      </div>

      <section className="dr-hero">
        <div className="dr-hero-text">
          <span className="dr-eyebrow">Admin panel</span>
          <h1>Document Requirements</h1>
          <p>Manage country-wise document requirements for Brands, Agencies and Creators. Set which documents are mandatory and get your users verified seamlessly.</p>
        </div>
      </section>

      <VerificationRequirementsEditor
        key={audience}
        audience={audience}
        initial={settings.verification[audience]}
        action={saveVerificationDocs.bind(null, audience)}
      />
    </div>
  );
}
