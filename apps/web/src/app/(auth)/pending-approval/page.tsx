import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { createClient } from "@/lib/supabase/server";
import { BrandVerificationCard } from "@/components/verification/BrandVerificationCard";
import { missingRequired, requirementsFor, uploadedDocs } from "@/lib/verification";

export default async function PendingApprovalPage() {
  // If an admin asked for more information (Admin → Brand Verification →
  // Request info), show exactly what they need.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  let infoRequest: string | null = null;
  let brand: { id: string; country: string | null } | null = null;
  if (user) {
    const { data } = await supabase.from("profiles").select("status_reason, account_type, country").eq("id", user.id).maybeSingle();
    // Brands now verify inside their portal, like creators.
    if (data?.account_type === "brand") redirect("/brand/verification");
    infoRequest = data?.status_reason ?? null;
    if (data?.account_type === "brand") brand = { id: user.id, country: data.country ?? null };
  }
  // Country-wise business documents (Admin → Verifications → Document requirements).
  const missing = brand ? missingRequired(await requirementsFor("brand", brand.country), await uploadedDocs(brand.id, "brand")) : [];

  return (
    <AuthShell wide={!!brand}>
      <div className="status-hero pending">
        <div className="status-icon">⏳</div>
        <h2>Account Pending Approval</h2>
        <p className="text-muted">
          Thanks for registering! Our team is verifying your business details. This usually takes
          less than 24 hours — we&apos;ll email you once approved.
        </p>
      </div>
      {infoRequest && (
        <div className="alert-banner warning mt-16">
          <span>
            <b>Our team needs more information:</b> {infoRequest}
          </span>
        </div>
      )}
      <div className="card card-tight mt-16" style={{ background: "var(--color-surface-alt)" }}>
        <div className="flex justify-between mb-8">
          <span className="text-sm">Business documents</span>
          {brand ? (
            <span className={`badge ${missing.length ? "badge-warning" : "badge-success"}`}>{missing.length ? `${missing.length} required left` : "Uploaded"}</span>
          ) : (
            <span className="badge badge-info">Submitted</span>
          )}
        </div>
        <div className="flex justify-between">
          <span className="text-sm">Verification review</span>
          <span className={`badge ${infoRequest ? "badge-danger" : "badge-warning"}`}>{infoRequest ? "Info requested" : "Pending"}</span>
        </div>
      </div>
      {brand && (
        <div className="card mt-16 pa-docs">
          <div className="card-header">
            <h3>Upload your business documents</h3>
          </div>
          <BrandVerificationCard profileId={brand.id} country={brand.country} compact />
        </div>
      )}
      <Link href="/login" className="btn btn-secondary btn-block mt-16">
        Back to Login
      </Link>
    </AuthShell>
  );
}
