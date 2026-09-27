import { createAdminClient } from "@/lib/supabase/admin";
import { isEmailProviderConnected, sendEmail } from "@/lib/email";
import { getPlatformSettings } from "@/lib/platform-settings";
import { resolvePrefs } from "@/lib/notification-prefs";

// The one way the app tells a user something. Respects the user's
// preferences (Notifications → Preferences): in-app row and/or e-mail per
// category. Uses the service role because notifications are almost always
// cross-account (the other party, not the caller). Never throws — a
// notification failing must not break the action that caused it.
export async function notifyProfile(
  profileId: string,
  n: { category: string; title: string; sub: string; link: string; emailSubject?: string; emailBody?: string },
) {
  try {
    const admin = createAdminClient();
    const { data: row, error } = await admin.from("profiles").select("notification_prefs").eq("id", profileId).maybeSingle();
    // Before migration 0040 the column doesn't exist — everything stays on.
    const prefs = resolvePrefs(error ? null : row?.notification_prefs);
    const pref = prefs[n.category] ?? { inapp: true, email: false };

    if (pref.inapp) {
      await admin.from("notifications").insert({
        profile_id: profileId,
        category: n.category,
        title: n.title,
        sub: n.sub,
        link_route: n.link,
        unread: true,
      });
    }

    if (!pref.email || !isEmailProviderConnected()) return;
    const settings = await getPlatformSettings();
    if (!settings.notifications.email) return;
    // Agency client brands have no inbox of their own — mail the agency that manages them.
    const { data: managed } = await admin.from("profiles").select("managed_by").eq("id", profileId).maybeSingle();
    const { data } = await admin.auth.admin.getUserById(managed?.managed_by ?? profileId);
    const email = data.user?.email;
    if (!email) return;
    const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
    const body = `${n.emailBody ?? n.sub}${site ? `\n\nOpen BrandGills: ${site}${n.link}` : ""}\n\nYou can change which e-mails you get under Notifications → Preferences.`;
    await sendEmail(email, n.emailSubject ?? n.title, body);
  } catch {
    // Swallowed on purpose (see above).
  }
}
