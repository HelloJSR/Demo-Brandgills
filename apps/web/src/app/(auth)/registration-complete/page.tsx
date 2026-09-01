import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";

export default function RegistrationCompletePage() {
  return (
    <AuthShell>
      <div className="status-hero success">
        <div className="status-icon">✓</div>
        <h2>You&apos;re all set!</h2>
        <p className="text-muted">
          Your BrandGills account has been created successfully. Let&apos;s finish setting up
          your profile.
        </p>
      </div>
      <Link href="/" className="btn btn-primary btn-block btn-lg mt-16">
        Go to Dashboard
      </Link>
    </AuthShell>
  );
}
