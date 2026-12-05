"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyAdmins } from "@/lib/notify";

export type ContactState = { error?: string; success?: string } | undefined;

const STATUS_WORD: Record<string, string> = { suspended: "suspended", rejected: "not approved", deactivated: "deactivated", pending: "pending" };

// "Contact support" on the account-status page. A deactivated, suspended or
// rejected member can't open their portal's Support page, so the message is
// saved here on the server for the signed-in user, as an Account ticket on the
// admin's support desk (Admin → Support). One open ticket at a time: a second
// message goes into the same ticket.
export async function contactSupportFromStatus(_prev: ContactState, formData: FormData): Promise<ContactState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Your session has ended. Log in again to contact support." };

  const body = String(formData.get("body") ?? "").trim();
  if (body.length < 10) return { error: "Tell us a little more (at least 10 characters)." };
  if (body.length > 4000) return { error: "Keep the message under 4,000 characters." };

  const db = createAdminClient();
  const { data: profile } = await db.from("profiles").select("id, status, account_type, full_name, business_name, username").eq("id", user.id).maybeSingle();
  if (!profile) return { error: "We couldn't find your account. Email support instead." };
  if (profile.status === "active") return { error: "Your account is active again. Log in and use Support inside your account." };

  const { data: open } = await db
    .from("support_tickets")
    .select("id")
    .eq("profile_id", user.id)
    .eq("category", "account")
    .in("status", ["open", "in_progress"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // A little flood guard: one message a minute.
  if (open) {
    const { data: last } = await db.from("support_messages").select("created_at").eq("ticket_id", open.id).eq("is_staff", false).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (last && Date.now() - new Date(last.created_at).getTime() < 60_000) return { error: "Message already sent. Please wait a minute before sending another." };
  }

  const name = profile.business_name || profile.full_name || profile.username || "A user";
  const subject = `Account ${STATUS_WORD[profile.status] ?? "restricted"}: help needed`;
  let ticketId = open?.id as string | undefined;
  if (!ticketId) {
    const { data: ticket, error } = await db.from("support_tickets").insert({ profile_id: user.id, subject, category: "account", priority: "high" }).select("id").single();
    if (error || !ticket) return { error: "Couldn't send your message. Please try again." };
    ticketId = ticket.id as string;
  } else {
    await db.from("support_tickets").update({ status: "open", last_reply_by_staff: false }).eq("id", ticketId);
  }
  const { error: msgError } = await db.from("support_messages").insert({ ticket_id: ticketId, sender_id: user.id, is_staff: false, body });
  if (msgError) return { error: "Couldn't send your message. Please try again." };

  await notifyAdmins({
    category: "support",
    title: `${open ? "New message" : "New ticket"}: ${subject}`,
    sub: `${name} (${profile.account_type}, ${STATUS_WORD[profile.status] ?? profile.status}) wrote from the account-status page.`,
    link: `/admin/support/${ticketId}`,
    emailSubject: subject,
    emailBody: body.length > 600 ? `${body.slice(0, 600)}…` : body,
    details: [
      { label: "From", value: `${name} (${profile.account_type})` },
      { label: "Account status", value: STATUS_WORD[profile.status] ?? profile.status },
    ],
    ctaLabel: "Reply to ticket",
  });
  revalidatePath("/account-status");
  return { success: "Message sent. Our team will reply here and by email." };
}
