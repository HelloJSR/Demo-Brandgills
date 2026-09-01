import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";

export default function PendingApprovalPage() {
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
      <div className="card card-tight mt-16" style={{ background: "var(--color-surface-alt)" }}>
        <div className="flex justify-between mb-8">
          <span className="text-sm">Business documents</span>
          <span className="badge badge-info">Submitted</span>
        </div>
        <div className="flex justify-between">
          <span className="text-sm">Verification review</span>
          <span className="badge badge-warning">Pending</span>
        </div>
      </div>
      <Link href="/login" className="btn btn-secondary btn-block mt-16">
        Back to Login
      </Link>
    </AuthShell>
  );
}
