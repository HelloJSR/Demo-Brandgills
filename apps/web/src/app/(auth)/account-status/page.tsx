import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AuthShell } from "@/components/auth/AuthShell";
import { getPlatformSettings } from "@/lib/platform-settings";
import { logoutAction } from "../actions";
import { ContactSupport } from "./ContactSupport";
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

type ThreadMessage = { id: string; body: string; is_staff: boolean; created_at: string };

export default async function AccountStatusPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let status: AccountStatus | null = null;
  let reason: string | null = null;
  let thread: ThreadMessage[] = [];
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("status, status_reason")
      .eq("id", user.id)
      .single<{ status: AccountStatus; status_reason: string | null }>();
    status = profile?.status ?? null;
    reason = profile?.status_reason ?? null;
    // The member's latest Account ticket, so support's replies show here too.
    const db = createAdminClient();
    const { data: ticket } = await db.from("support_tickets").select("id").eq("profile_id", user.id).eq("category", "account").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (ticket) {
      const { data: msgs } = await db.from("support_messages").select("id, body, is_staff, created_at").eq("ticket_id", ticket.id).order("created_at", { ascending: true }).limit(20);
      thread = (msgs ?? []) as ThreadMessage[];
    }
  }
  const settings = await getPlatformSettings();

  const copy = (status && COPY[status]) || {
    title: "Account Access Restricted",
    body: "Contact support for help with your account.",
  };
  const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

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
      {thread.length > 0 && (
        <div className="acs-thread" aria-label="Your messages with support">
          {thread.map((m) => (
            <div key={m.id} className={`acs-msg${m.is_staff ? " staff" : ""}`}>
              <span>
                {m.is_staff ? "BrandGills support" : "You"} · {when(m.created_at)}
              </span>
              <p>{m.body}</p>
            </div>
          ))}
        </div>
      )}
      {user && <ContactSupport email={settings.general.support_email ?? ""} phone={settings.general.support_phone ?? ""} hasThread={thread.length > 0} />}
      <form action={logoutAction}>
        <button className="btn btn-secondary btn-block mt-16" type="submit">
          Log Out
        </button>
      </form>
    </AuthShell>
  );
}
