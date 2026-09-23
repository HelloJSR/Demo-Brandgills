import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { createClient } from "@/lib/supabase/server";

export default async function PendingApprovalPage() {
  // If an admin asked for more information (Admin → Account Approvals →
  // Request info), show exactly what they need.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  let infoRequest: string | null = null;
  if (user) {
    const { data } = await supabase.from("profiles").select("status_reason").eq("id", user.id).maybeSingle();
    infoRequest = data?.status_reason ?? null;
  }

  return (
    <AuthShell>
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
          <span className="badge badge-info">Submitted</span>
        </div>
        <div className="flex justify-between">
          <span className="text-sm">Verification review</span>
          <span className={`badge ${infoRequest ? "badge-danger" : "badge-warning"}`}>{infoRequest ? "Info requested" : "Pending"}</span>
        </div>
      </div>
      <Link href="/login" className="btn btn-secondary btn-block mt-16">
        Back to Login
      </Link>
    </AuthShell>
  );
}
