"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { SUPPORT_CATEGORIES, type SupportCategory } from "@brandgills/shared";

export type ActionState = { error?: string; success?: string } | undefined;

// User side of the support desk (§4.18 "Manage customer support requests,
// user queries, complaints, feedback, and issue resolution").
export async function openSupportTicket(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const subject = String(formData.get("subject") ?? "").trim();
  const category = String(formData.get("category") ?? "other") as SupportCategory;
  const body = String(formData.get("body") ?? "").trim();
  if (!subject || subject.length > 150) return { error: "Enter a subject (max 150 characters)." };
  if (!body) return { error: "Describe the issue." };
  if (!SUPPORT_CATEGORIES.includes(category)) return { error: "Choose a category." };

  const supabase = await createClient();
  const { data: ticket, error } = await supabase
    .from("support_tickets")
    .insert({ profile_id: profile.id, subject, category, priority: category === "dispute" || category === "payment" ? "high" : "normal" })
    .select("id")
    .single();
  if (error) return { error: error.message };

  const { error: msgError } = await supabase.from("support_messages").insert({ ticket_id: ticket.id, sender_id: profile.id, is_staff: false, body });
  if (msgError) return { error: msgError.message };

  revalidatePath(`/${profile.account_type}/support`);
  redirect(`/${profile.account_type}/support/${ticket.id}`);
}

export async function replyToSupportTicket(ticketId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return { error: "Write a reply." };

  const supabase = await createClient();
  const { error } = await supabase.from("support_messages").insert({ ticket_id: ticketId, sender_id: profile.id, is_staff: false, body });
  if (error) return { error: "This ticket is closed or unavailable." };

  revalidatePath(`/${profile.account_type}/support/${ticketId}`);
  return { success: "Reply sent." };
}
