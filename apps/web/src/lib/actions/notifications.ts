"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { NOTIF_CATEGORIES, resolvePrefs, type NotifPrefs } from "@/lib/notification-prefs";
import { setupPending } from "@/lib/setup-pending";

function revalidateAll() {
  revalidatePath("/creator/notifications");
  revalidatePath("/brand/notifications");
}

export async function markNotificationRead(id: string) {
  const supabase = await createClient();
  await supabase.from("notifications").update({ unread: false }).eq("id", id);
  revalidateAll();
}

/** Marks it read, then goes where the notification points (same-site paths only). */
export async function openNotification(id: string, link: string | null) {
  const supabase = await createClient();
  await supabase.from("notifications").update({ unread: false }).eq("id", id);
  revalidateAll();
  if (link && link.startsWith("/") && !link.startsWith("//")) redirect(link);
}

export async function markAllNotificationsRead(profileId: string) {
  const supabase = await createClient();
  await supabase.from("notifications").update({ unread: false }).eq("profile_id", profileId).eq("unread", true);
  revalidateAll();
}

export type PrefsState = { error?: string; success?: string } | undefined;

export async function saveNotificationPrefs(_prev: PrefsState, formData: FormData): Promise<PrefsState> {
  const profile = await getCurrentProfile();
  const next: NotifPrefs = {};
  for (const c of NOTIF_CATEGORIES) {
    next[c.key] = { inapp: c.inappLocked ? true : formData.get(`${c.key}.inapp`) === "on", email: c.emailLocked ? true : formData.get(`${c.key}.email`) === "on" };
  }
  const { error } = await createAdminClient()
    .from("profiles")
    .update({ notification_prefs: resolvePrefs(next) })
    .eq("id", profile.id);
  if (error) return { error: /notification_prefs/.test(error.message) ? setupPending("Preferences aren't set up yet (run migration 0040).") : error.message };
  revalidateAll();
  return { success: "Preferences saved." };
}
