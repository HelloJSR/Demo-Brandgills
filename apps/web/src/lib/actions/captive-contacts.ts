"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";

// Captive Portal → customers. A database trigger (migration 0105) adds every WiFi guest
// who said yes to offers to the Email and WhatsApp customer lists, tagged "Captive
// Portal", with their store and guest tags, and keeps them current. "Sync now" copies
// any guests from before that, for this brand.

/** Same shape as the Email / WhatsApp list actions, so their notices show it. */
export type SyncResult = { error?: string; success?: string; count?: number };

export async function syncCaptiveContacts(): Promise<SyncResult> {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Customers are for brand accounts." };
  if ((await currentWorkspaceRole()) === "viewer") return { error: "Your role can view customers but not change them." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sync_captive_contacts", { p_brand: profile.id });
  if (error) {
    if (/sync_captive_contacts|function .* does not exist|schema cache/i.test(error.message)) return { error: "Captive Portal customers need one database update (migration 0105) first." };
    return { error: "Couldn't sync right now. Please try again." };
  }
  revalidatePath("/brand/ai-studio", "layout");
  revalidatePath("/brand/marketing/email", "layout");
  revalidatePath("/brand/marketing/whatsapp", "layout");
  const count = Number(data ?? 0);
  return { count, success: count ? `Synced ${count.toLocaleString("en-IN")} Captive Portal guest${count === 1 ? "" : "s"} who said yes to offers.` : "No Captive Portal guests have said yes to offers yet." };
}
