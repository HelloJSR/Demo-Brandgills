import { Icon } from "@/components/icons/Icon";
import { DocChecklist } from "@/components/verification/DocChecklist";
import { SubmitVerificationButton } from "@/components/verification/SubmitVerificationButton";
import { missingRequired, requirementsFor, uploadedDocs } from "@/lib/verification";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import type { CreatorProfile } from "@brandgills/shared";

const STATUS: Record<CreatorProfile["verification_status"], { label: string; tone: string }> = {
  unverified: { label: "Not submitted", tone: "neutral" },
  pending: { label: "Pending review", tone: "warning" },
  verified: { label: "Verified", tone: "success" },
  rejected: { label: "Rejected — fix and resubmit", tone: "danger" },
};

/** Creator profile → Verification: the documents the admin set for the creator's country. */
export async function CreatorVerificationCard({ profileId, country, status }: { profileId: string; country: string | null; status: CreatorProfile["verification_status"] }) {
  const [reqs, docs] = await Promise.all([requirementsFor("creator", country), uploadedDocs(profileId, "creator")]);
  const missing = missingRequired(reqs, docs);
  const locked = status === "pending" || status === "verified";
  const countryName = COUNTRY_OPTIONS.find((c) => c.code === country)?.label ?? "your country";

  return (
    <div className="card mt-16 verify-card">
      <div className="verify-head">
        <div className="verify-head-icon">
          <Icon name="shield" size={18} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="fw-600">Verification documents</div>
          <div className="text-xs text-muted mt-8">
            The documents needed in {countryName} for the Verified Creator badge. Files stay private — only the BrandGills review team sees them.
          </div>
        </div>
        <span className={`badge badge-${STATUS[status].tone}`}>{STATUS[status].label}</span>
      </div>

      <div className="mt-16">
        <DocChecklist
          audience="creator"
          requirements={reqs}
          docs={docs.map((d) => ({ key: d.key, number: d.number, status: d.status, reviewNote: d.reviewNote, uploadedAt: d.uploadedAt, url: d.url }))}
          locked={locked}
        />
      </div>

      {status === "verified" ? (
        <p className="text-xs text-muted mt-16">You&apos;re verified — the badge is live on your profile and media kit.</p>
      ) : status === "pending" ? (
        <p className="text-xs text-muted mt-16">Submitted — our team is reviewing your documents. You&apos;ll get a notification once it&apos;s done.</p>
      ) : (
        <div className="vd-footer mt-16">
          <span className="text-xs text-muted">
            {missing.length ? `Still needed: ${missing.map((m) => m.label).join(", ")}` : "All required documents are uploaded."}
          </span>
          <SubmitVerificationButton disabled={missing.length > 0 || docs.length === 0} resubmit={status === "rejected"} />
        </div>
      )}
    </div>
  );
}
