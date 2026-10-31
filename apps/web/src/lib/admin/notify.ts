import { notifyProfile, type NotifyInput } from "@/lib/notify";

// Tells a user about an admin decision — in-app and/or e-mail, following
// the user's notification preferences (see lib/notify.ts).
export async function notifyUser(
  profileId: string,
  n: NotifyInput,
) {
  await notifyProfile(profileId, n);
}
