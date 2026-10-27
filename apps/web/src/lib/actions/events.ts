"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { gateActionFeature } from "@/lib/features";

export type ActionState = { error?: string; success?: string } | undefined;

function revalidateCalendars() {
  revalidatePath("/creator/calendar");
  revalidatePath("/brand/calendar");
  revalidatePath("/sales/calendar");
}

export async function registerForEvent(eventId: string): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const gate = await gateActionFeature(profile.id, "creator.event_join");
  if (!gate.ok) return { error: gate.error };
  const supabase = await createClient();
  const { error } = await supabase.from("event_registrations").insert({ event_id: eventId, creator_id: profile.id });
  if (error && !error.message.includes("duplicate")) return { error: error.message };
  revalidateCalendars();
  return { success: "Registered." };
}

export async function unregisterFromEvent(eventId: string): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const { error } = await supabase.from("event_registrations").delete().eq("event_id", eventId).eq("creator_id", profile.id);
  if (error) return { error: error.message };
  revalidateCalendars();
  return { success: "Registration cancelled." };
}
