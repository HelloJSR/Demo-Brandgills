import { notifyProfile } from "@/lib/notify";

// Tells a user about an admin decision — in-app and/or e-mail, following
// the user's notification preferences (see lib/notify.ts).
export async function notifyUser(
  profileId: string,
  n: { category: string; title: string; sub: string; link: string; emailSubject?: string; emailBody?: string },
) {
  await notifyProfile(profileId, n);
}
