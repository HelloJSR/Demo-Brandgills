"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { notifyUser } from "@/lib/admin/notify";
import { SUPPORT_PRIORITIES, SUPPORT_STATUSES, type SupportPriority, type SupportStatus } from "@brandgills/shared";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { screenshotFiles, uploadScreenshots } from "@/lib/support-attachments";

export async function adminReplyToTicket(ticketId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const body = String(formData.get("body") ?? "").trim();
  const nextStatus = String(formData.get("status") ?? "") as SupportStatus;
  if (!body) return { error: "Write a reply." };

  const supabase = await createClient();
  const { data: ticket } = await supabase.from("support_tickets").select("id, profile_id, subject, status, assigned_to").eq("id", ticketId).single();
  if (!ticket) return { error: "Ticket not found." };

  const shots = await uploadScreenshots(screenshotFiles(formData), admin.id);
  if ("error" in shots) return { error: shots.error };
  const { error } = await supabase
    .from("support_messages")
    .insert({ ticket_id: ticketId, sender_id: admin.id, is_staff: true, body, ...(shots.attachments.length ? { attachments: shots.attachments } : {}) });
  if (error) return { error: shots.attachments.length && /attachments/i.test(error.message) ? "Screenshots need migration 0078 in Supabase." : error.message };

  const status = SUPPORT_STATUSES.includes(nextStatus) ? nextStatus : ticket.status === "open" ? "in_progress" : ticket.status;
  await supabase
    .from("support_tickets")
    .update({ status, assigned_to: ticket.assigned_to ?? admin.id })
    .eq("id", ticketId);

  const { data: owner } = await supabase.from("profiles").select("account_type").eq("id", ticket.profile_id).single();
  await logAdminAction(admin.id, "support.reply", { targetUserId: ticket.profile_id, entityType: "support_ticket", entityId: ticketId, metadata: { status } });
  await notifyUser(ticket.profile_id, {
    category: "support",
    title: `Support replied: ${ticket.subject}`,
    sub: body.slice(0, 200),
    link: `/${owner?.account_type ?? "creator"}/support/${ticketId}`,
    emailSubject: `BrandGills Support: ${ticket.subject}`,
    emailBody: `${body}\n\nReply from your BrandGills dashboard → Help & Support.`,
  });

  revalidatePath("/admin/support");
  revalidatePath(`/admin/support/${ticketId}`);
  return { success: "Reply sent." };
}

export async function updateTicket(ticketId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const status = String(formData.get("status") ?? "") as SupportStatus;
  const priority = String(formData.get("priority") ?? "") as SupportPriority;
  if (!SUPPORT_STATUSES.includes(status) || !SUPPORT_PRIORITIES.includes(priority)) return { error: "Invalid status or priority." };

  const supabase = await createClient();
  const { error } = await supabase.from("support_tickets").update({ status, priority }).eq("id", ticketId);
  if (error) return { error: error.message };
  await logAdminAction(admin.id, "support.update", { entityType: "support_ticket", entityId: ticketId, metadata: { status, priority } });

  revalidatePath("/admin/support");
  revalidatePath(`/admin/support/${ticketId}`);
  return { success: "Ticket updated." };
}
