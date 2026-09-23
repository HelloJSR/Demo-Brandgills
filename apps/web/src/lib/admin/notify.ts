import { createAdminClient } from "@/lib/supabase/admin";
import { isEmailProviderConnected, sendEmail } from "@/lib/email";
import { getPlatformSettings } from "@/lib/platform-settings";

// Tells a user about an admin decision: always an in-app notification, plus
// an e-mail when the e-mail channel is enabled in Settings and Resend is
// configured. E-mail failure never blocks the admin action itself.
export async function notifyUser(
  profileId: string,
  n: { category: string; title: string; sub: string; link: string; emailSubject?: string; emailBody?: string },
) {
  const admin = createAdminClient();
  await admin.from("notifications").insert({
    profile_id: profileId,
    category: n.category,
    title: n.title,
    sub: n.sub,
    link_route: n.link,
    unread: true,
  });

  if (!n.emailSubject || !isEmailProviderConnected()) return;
  const settings = await getPlatformSettings();
  if (!settings.notifications.email) return;

  const { data } = await admin.auth.admin.getUserById(profileId);
  const email = data.user?.email;
  if (!email) return;
  await sendEmail(email, n.emailSubject, n.emailBody ?? n.sub).catch(() => undefined);
}
