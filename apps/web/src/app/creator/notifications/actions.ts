"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function markNotificationRead(id: string) {
  const supabase = await createClient();
  await supabase.from("notifications").update({ unread: false }).eq("id", id);
  revalidatePath("/creator/notifications");
}

export async function markAllNotificationsRead(profileId: string) {
  const supabase = await createClient();
  await supabase.from("notifications").update({ unread: false }).eq("profile_id", profileId).eq("unread", true);
  revalidatePath("/creator/notifications");
}
