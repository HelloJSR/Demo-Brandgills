import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { markNotificationRead, markAllNotificationsRead } from "@/lib/actions/notifications";

export async function NotificationsPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const { data: notifications } = await supabase
    .from("notifications")
    .select("id, category, title, sub, unread, created_at")
    .eq("profile_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(50);

  const rows = notifications ?? [];
  const hasUnread = rows.some((n) => n.unread);

  return (
    <div>
      <PageHeader
        title="Notifications"
        actions={
          hasUnread ? (
            <form action={markAllNotificationsRead.bind(null, profile.id)}>
              <button className="btn btn-secondary btn-sm" type="submit">
                Mark all read
              </button>
            </form>
          ) : undefined
        }
      />
      <div className="table-wrap">
        {rows.length === 0 ? (
          <EmptyState icon="notification" title="No notifications yet" desc="You'll see collaboration, agreement and payment updates here." />
        ) : (
          <div className="dropdown-list" style={{ maxHeight: "none" }}>
            {rows.map((n) => (
              <form key={n.id} action={markNotificationRead.bind(null, n.id)}>
                <button
                  type="submit"
                  className={`notif-item${n.unread ? " unread" : ""}`}
                  style={{ width: "100%", textAlign: "left", border: "none", background: n.unread ? "var(--color-gold-soft)" : "transparent" }}
                >
                  <div className="ni-icon">
                    <Icon name="notification" size={15} />
                  </div>
                  <div className="ni-body">
                    <div className="ni-title">{n.title}</div>
                    {n.sub && <div className="ni-sub">{n.sub}</div>}
                    <div className="ni-time">{new Date(n.created_at).toLocaleString("en-IN")}</div>
                  </div>
                </button>
              </form>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
