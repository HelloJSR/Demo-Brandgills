import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon, type IconName } from "@/components/icons/Icon";
import { BrandVerificationCard } from "@/components/verification/BrandVerificationCard";
import { missingRequired, requirementsFor, uploadedDocs } from "@/lib/verification";
import { fmtDate } from "@/lib/format";
import { orgLabel } from "@/lib/portal";

type Status = "unverified" | "pending" | "rejected" | "verified";

const bannerFor = (org: string): Record<Status, { tone: string; icon: IconName; title: string; text: string }> => ({
  unverified: {
    tone: "info",
    icon: "shield",
    title: "Upload your business documents to unlock your panel",
    text: `Upload the documents listed below. The rest of BrandGills opens once our team approves your ${org}.`,
  },
  pending: {
    tone: "warn",
    icon: "clock",
    title: `Your ${org} is under review`,
    text: "Our team is verifying your business details. This usually takes less than 24 hours — you'll be notified as soon as it's approved, and every section will open.",
  },
  rejected: {
    tone: "danger",
    icon: "info",
    title: "Our team needs more information",
    text: "Check the note below and the comments on each document, update what's needed and we'll review it again.",
  },
  verified: {
    tone: "ok",
    icon: "checkCircle",
    title: `Your ${org} is verified`,
    text: "Your business is approved and every section is unlocked.",
  },
});

const STATUS_LABEL: Record<Status, string> = { unverified: "Documents needed", pending: "Under review", rejected: "Info requested", verified: "Verified" };

// Brand → Verification: the same section creators get. While the brand waits
// for approval this is the only part of the portal that opens.
export default async function BrandVerificationPage() {
  const profile = await getCurrentProfile();
  const [reqs, docs] = await Promise.all([requirementsFor("brand", profile.country), uploadedDocs(profile.id, "brand")]);
  const missing = missingRequired(reqs, docs);

  const status: Status =
    profile.status === "pending_approval" ? (profile.status_reason ? "rejected" : missing.length ? "unverified" : "pending") : "verified";
  const banner = bannerFor(orgLabel(profile).toLowerCase())[status];
  const submittedAt = docs.length ? docs.map((d) => d.uploadedAt).sort().at(-1) ?? null : null;

  return (
    <div className="form-page-centered">
      <PageHeader title="Verification" sub="Verify your business to unlock every section of BrandGills." />

      <div className={`vg-banner vg-banner-${banner.tone}`}>
        <span className="vg-banner-icon">
          <Icon name={banner.icon} size={22} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="vg-banner-top">
            <b>{banner.title}</b>
            <span className={`vg-status vg-status-${banner.tone}`}>{STATUS_LABEL[status]}</span>
          </div>
          <p>{banner.text}</p>
          {status === "rejected" && profile.status_reason && (
            <p>
              <b>Note from our team:</b> {profile.status_reason}
            </p>
          )}
          {status === "pending" && submittedAt && <p className="vg-banner-meta">Documents received on {fmtDate(submittedAt)}</p>}
          {status === "unverified" && missing.length > 0 && <p className="vg-banner-meta">Still needed: {missing.map((m) => m.label).join(", ")}</p>}
          {status === "verified" && (
            <Link href="/brand/dashboard" className="btn btn-gold btn-sm mt-8">
              Go to dashboard <Icon name="arrowRight" size={14} />
            </Link>
          )}
        </div>
      </div>

      <div className="mt-16">
        <BrandVerificationCard profileId={profile.id} country={profile.country} />
      </div>
    </div>
  );
}
