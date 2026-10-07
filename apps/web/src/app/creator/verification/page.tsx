import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon, type IconName } from "@/components/icons/Icon";
import { CreatorVerificationCard } from "@/components/verification/CreatorVerificationCard";
import { uploadedDocs } from "@/lib/verification";
import { fmtDate } from "@/lib/format";
import type { CreatorProfile } from "@brandgills/shared";

type Status = CreatorProfile["verification_status"];

const BANNER: Record<Status, { tone: string; icon: IconName; title: string; text: string }> = {
  unverified: {
    tone: "info",
    icon: "shield",
    title: "Submit your documents to unlock your panel",
    text: "Upload the documents listed below and press Submit for verification. The rest of BrandGills opens once our team approves your profile.",
  },
  pending: {
    tone: "warn",
    icon: "clock",
    title: "Your application is under review",
    text: "Our team will review your profile within 2 working days and get back to you. You'll be notified as soon as it's approved, and every section will open.",
  },
  rejected: {
    tone: "danger",
    icon: "info",
    title: "We couldn't approve your documents yet",
    text: "Check the note on each document below, replace what needs fixing and submit again. We'll review it within 2 working days.",
  },
  verified: {
    tone: "ok",
    icon: "checkCircle",
    title: "You're verified",
    text: "Your profile is approved and every section is unlocked.",
  },
};

const STATUS_LABEL: Record<Status, string> = { unverified: "Not submitted", pending: "Under review", rejected: "Needs changes", verified: "Verified" };

export default async function CreatorVerificationPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const { data: cp } = await supabase.from("creator_profiles").select("verification_status").eq("profile_id", profile.id).maybeSingle<{ verification_status: Status }>();
  const status: Status = cp?.verification_status ?? "unverified";
  const docs = await uploadedDocs(profile.id, "creator");
  const submittedAt = docs.length ? docs.map((d) => d.uploadedAt).sort().at(-1) ?? null : null;
  const banner = BANNER[status];

  return (
    <div className="form-page-centered">
      <PageHeader title="Verification" sub="Verify your profile to unlock every section of BrandGills." />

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
          {status === "pending" && submittedAt && <p className="vg-banner-meta">Submitted on {fmtDate(submittedAt)}</p>}
          {status === "verified" && (
            <Link href="/creator/dashboard" className="btn btn-gold btn-sm mt-8">
              Go to dashboard <Icon name="arrowRight" size={14} />
            </Link>
          )}
        </div>
      </div>

      <CreatorVerificationCard profileId={profile.id} country={profile.country} status={status} />
    </div>
  );
}
