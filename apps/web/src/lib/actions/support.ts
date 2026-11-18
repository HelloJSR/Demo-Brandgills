"use server";

import { revalidatePath } from "next/cache";
import { notifyAdmins } from "@/lib/notify";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { SUPPORT_CATEGORIES, type SupportCategory } from "@brandgills/shared";
import { screenshotFiles, uploadScreenshots } from "@/lib/support-attachments";
import { setupPending } from "@/lib/setup-pending";

const migrationHint = () => setupPending("Screenshots need migration 0078 in Supabase.");

export type ActionState = { error?: string; success?: string } | undefined;

// User side of the support desk (§4.18 "Manage customer support requests,
// user queries, complaints, feedback, and issue resolution").
export async function openSupportTicket(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const subject = String(formData.get("subject") ?? "").trim();
  const category = String(formData.get("category") ?? "other") as SupportCategory;
  const topic = String(formData.get("category_other") ?? "").trim().slice(0, 120);
  const bodyRaw = String(formData.get("body") ?? "").trim();
  // "Something else": what it is goes at the top of the message.
  const body = category === "other" && topic ? `Topic: ${topic}\n\n${bodyRaw}` : bodyRaw;
  if (!subject || subject.length > 150) return { error: "Enter a subject (max 150 characters)." };
  if (!body) return { error: "Describe the issue." };
  if (!SUPPORT_CATEGORIES.includes(category)) return { error: "Choose a category." };

  const shots = await uploadScreenshots(screenshotFiles(formData), profile.id);
  if ("error" in shots) return { error: shots.error };

  const supabase = await createClient();
  const collaborationId = String(formData.get("collaboration_id") ?? "").trim() || null;
  if (collaborationId) {
    const { data: collab } = await supabase.from("collaborations").select("brand_id, creator_id").eq("id", collaborationId).maybeSingle();
    if (!collab || (collab.brand_id !== profile.id && collab.creator_id !== profile.id)) return { error: "That collaboration isn't yours." };
  }
  const { data: ticket, error } = await supabase
    .from("support_tickets")
    .insert({
      profile_id: profile.id,
      subject,
      category,
      collaboration_id: collaborationId,
      priority: category === "dispute" || category === "payment" ? "high" : "normal",
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  const { error: msgError } = await supabase
    .from("support_messages")
    .insert({ ticket_id: ticket.id, sender_id: profile.id, is_staff: false, body, ...(shots.attachments.length ? { attachments: shots.attachments } : {}) });
  if (msgError) return { error: shots.attachments.length && /attachments/i.test(msgError.message) ? migrationHint() : msgError.message };

  await notifyAdmins({
    category: "support",
    title: `New support ticket: ${subject}`,
    sub: `${profile.business_name || profile.full_name || profile.username || "A user"} (${profile.account_type}) opened a ${category} ticket.`,
    link: `/admin/support/${ticket.id}`,
    emailSubject: `New support ticket: ${subject}`,
    emailBody: body.length > 600 ? `${body.slice(0, 600)}…` : body,
    details: [
      { label: "From", value: `${profile.business_name || profile.full_name || profile.username || "A user"} (${profile.account_type})` },
      { label: "Category", value: category },
      { label: "Priority", value: category === "dispute" || category === "payment" ? "High" : "Normal" },
    ],
    ctaLabel: "Reply to ticket",
  });
  revalidatePath(`/${profile.account_type}/support`);
  redirect(`/${profile.account_type}/support/${ticket.id}`);
}

export async function replyToSupportTicket(ticketId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return { error: "Write a reply." };

  const shots = await uploadScreenshots(screenshotFiles(formData), profile.id);
  if ("error" in shots) return { error: shots.error };

  const supabase = await createClient();
  const { error } = await supabase
    .from("support_messages")
    .insert({ ticket_id: ticketId, sender_id: profile.id, is_staff: false, body, ...(shots.attachments.length ? { attachments: shots.attachments } : {}) });
  if (error) return { error: shots.attachments.length && /attachments/i.test(error.message) ? migrationHint() : "This ticket is closed or unavailable." };

  revalidatePath(`/${profile.account_type}/support/${ticketId}`);
  return { success: "Reply sent." };
}
