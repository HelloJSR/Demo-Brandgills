import { getCurrentProfile } from "@/lib/auth/require-role";
import { notificationLink } from "@/lib/notification-links";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolvePrefs } from "@/lib/notification-prefs";
import { NotificationsBoard } from "./NotificationsBoard";

export async function NotificationsPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const [{ data: notifications }, prefsRow] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, category, title, sub, unread, link_route, created_at")
      .eq("profile_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(100),
    // Before migration 0040 the column doesn't exist — the defaults show.
    createAdminClient().from("profiles").select("notification_prefs").eq("id", profile.id).maybeSingle(),
  ]);

  return (
    <NotificationsBoard
      profileId={profile.id}
      rows={(notifications ?? []).map((n) => ({ ...n, link_route: notificationLink(n.title, n.link_route) }))}
      prefs={resolvePrefs(prefsRow.error ? null : prefsRow.data?.notification_prefs)}
    />
  );
}
