"use client";

import { useActionState } from "react";
import { submitVerification, type ActionState } from "./actions";
import { Icon } from "@/components/icons/Icon";
import type { CreatorProfile } from "@brandgills/shared";

const STATUS_LABEL: Record<CreatorProfile["verification_status"], string> = {
  unverified: "Not Submitted",
  pending: "Pending Review",
  verified: "Verified",
  rejected: "Rejected — Resubmit",
};
const STATUS_TONE: Record<CreatorProfile["verification_status"], string> = {
  unverified: "badge-neutral",
  pending: "badge-warning",
  verified: "badge-success",
  rejected: "badge-danger",
};

export function VerificationSection({
  licenseNumber,
  verificationStatus,
}: {
  licenseNumber: string | null;
  verificationStatus: CreatorProfile["verification_status"];
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(submitVerification, undefined);
  const locked = verificationStatus === "pending" || verificationStatus === "verified";

  return (
    <div className="card mt-16 verify-card">
      <div className="verify-head">
        <div className="verify-head-icon">
          <Icon name="shield" size={18} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="fw-600">Official Influencer License &amp; Verification</div>
          <div className="text-xs text-muted mt-8">
            Upload your government media / trade license (e.g. NMC / Dubai Media Council) to earn the Verified Creator badge.
          </div>
        </div>
        <span className={`badge ${STATUS_TONE[verificationStatus]}`}>{STATUS_LABEL[verificationStatus]}</span>
      </div>

      {state?.error && <div className="auth-error mt-16">{state.error}</div>}
      {state?.success && (
        <div className="text-xs mt-16" style={{ color: "var(--color-success)" }}>
          {state.success}
        </div>
      )}

      {locked ? (
        <div className="text-xs text-muted mt-16">
          {verificationStatus === "verified"
            ? `License${licenseNumber ? ` #${licenseNumber}` : ""} verified — your badge is live on your profile and Media Kit.`
            : `License #${licenseNumber} submitted and awaiting admin review.`}
        </div>
      ) : (
        <form action={formAction} className="mt-16">
          <div className="field">
            <label htmlFor="license_number">
              License Number <span className="req">*</span>
            </label>
            <input id="license_number" name="license_number" type="text" placeholder="NMC-2026-DXB-8812" defaultValue={licenseNumber ?? ""} required />
          </div>
          <div className="field">
            <label htmlFor="license_document">
              License Document (PDF, JPG, PNG) <span className="req">*</span>
            </label>
            <input id="license_document" name="license_document" type="file" accept="application/pdf,image/png,image/jpeg" required />
          </div>
          <button className="btn btn-gold btn-sm" type="submit" disabled={pending}>
            {pending ? "Submitting…" : verificationStatus === "rejected" ? "Resubmit for Review" : "Submit for Verification"}
          </button>
        </form>
      )}
    </div>
  );
}
