import { DocChecklist } from "@/components/verification/DocChecklist";
import { missingRequired, requirementsFor, uploadedDocs } from "@/lib/verification";
import { COUNTRY_OPTIONS } from "@/lib/currency";

/** Brand → business verification documents for the brand's country (pending-approval page + profile). */
export async function BrandVerificationCard({ profileId, country, locked = false, compact = false }: { profileId: string; country: string | null; locked?: boolean; compact?: boolean }) {
  const [reqs, docs] = await Promise.all([requirementsFor("brand", country), uploadedDocs(profileId, "brand")]);
  const missing = missingRequired(reqs, docs);
  const countryName = COUNTRY_OPTIONS.find((c) => c.code === country)?.label ?? "your country";
  const approved = docs.filter((d) => d.status === "approved").length;

  return (
    <div className={compact ? "" : "card"}>
      {!compact && (
        <div className="card-header">
          <h3>Business verification</h3>
          <span className={`badge badge-${missing.length ? "warning" : "success"}`}>{missing.length ? `${missing.length} required left` : "Required documents uploaded"}</span>
        </div>
      )}
      <p className="text-xs text-muted mb-12">
        Documents needed for businesses in {countryName}. Files stay private — only the BrandGills review team sees them.
        {approved ? ` ${approved} already approved.` : ""}
      </p>
      <DocChecklist
        audience="brand"
        requirements={reqs}
        docs={docs.map((d) => ({ key: d.key, number: d.number, status: d.status, reviewNote: d.reviewNote, uploadedAt: d.uploadedAt, url: d.url }))}
        locked={locked}
      />
    </div>
  );
}
