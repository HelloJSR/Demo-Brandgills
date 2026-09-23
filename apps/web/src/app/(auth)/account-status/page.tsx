import { createClient } from "@/lib/supabase/server";
import { AuthShell } from "@/components/auth/AuthShell";
import { logoutAction } from "../actions";
import type { AccountStatus } from "@brandgills/shared";

const COPY: Record<string, { title: string; body: string }> = {
  suspended: {
    title: "Account Suspended",
    body: "Your account has been temporarily suspended. Contact support if you believe this is a mistake.",
  },
  rejected: {
    title: "Registration Not Approved",
    body: "We were unable to approve your registration. Contact support for details.",
  },
  deactivated: {
    title: "Account Deactivated",
    body: "This account has been deactivated. Contact support to reactivate it.",
  },
};

export default async function AccountStatusPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let status: AccountStatus | null = null;
  let reason: string | null = null;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("status, status_reason")
      .eq("id", user.id)
      .single<{ status: AccountStatus; status_reason: string | null }>();
    status = profile?.status ?? null;
    reason = profile?.status_reason ?? null;
  }

  const copy = (status && COPY[status]) || {
    title: "Account Access Restricted",
    body: "Contact support for help with your account.",
  };

  return (
    <AuthShell>
      <div className="status-hero pending">
        <div className="status-icon">⚠</div>
        <h2>{copy.title}</h2>
        <p className="text-muted">{copy.body}</p>
        {reason && (
          <p className="text-sm mt-8">
            <b>Reason:</b> {reason}
          </p>
        )}
      </div>
      <form action={logoutAction}>
        <button className="btn btn-secondary btn-block mt-16" type="submit">
          Log Out
        </button>
      </form>
    </AuthShell>
  );
}
