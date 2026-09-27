"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { notifyUser } from "@/lib/admin/notify";
import { recordSaleWithOverrides, wouldCreateSponsorLoop } from "@/lib/sales-commission";
import { REFERRAL_ITEM_TYPES, type ReferralItemType } from "@brandgills/shared";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { fmtAdmin, fromAdmin } from "@/lib/format";
import { fmtForProfile } from "@/lib/profile-currency";

// Sales team administration (§4.22): members + their sponsor (upline),
// referral codes, commission rules, targets, and the approve → pay
// commission workflow. Team (multi-level) overrides: lib/sales-commission.ts.

function newCode(): string {
  // 8 chars, no easily-confused characters.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(randomBytes(8), (b) => alphabet[b % alphabet.length]).join("");
}

/**
 * Resolves the sponsor picked in a form — either chosen from the member list
 * (`sponsor_id`) or typed as their referral code (`sponsor_code`).
 * Returns null for "no sponsor".
 */
async function resolveSponsor(fd: FormData): Promise<{ id: string | null } | { error: string }> {
  const service = createAdminClient();
  const code = String(fd.get("sponsor_code") ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (code) {
    const { data } = await service.from("profiles").select("id").eq("referral_code", code).eq("account_type", "sales").maybeSingle();
    if (!data) return { error: `No sales team member has the referral code ${code}.` };
    return { id: data.id };
  }
  const id = String(fd.get("sponsor_id") ?? "").trim();
  if (!id) return { id: null };
  const { data } = await service.from("profiles").select("id, account_type").eq("id", id).maybeSingle();
  if (!data || data.account_type !== "sales") return { error: "The chosen sponsor isn't a sales team member." };
  return { id: data.id };
}

export async function saveSalesMember(userId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const pctRaw = String(formData.get("commission_pct") ?? "").trim();
  const targetRaw = String(formData.get("target") ?? "").trim();
  const regenerate = formData.get("regenerate") === "on";

  const pct = pctRaw === "" ? null : Number(pctRaw);
  if (pct !== null && !(pct >= 0 && pct <= 100)) return { error: "Commission must be 0–100%." };
  // Money is entered in the admin currency (AED); stored in INR.
  const target = targetRaw === "" ? null : fromAdmin(Number(targetRaw));
  if (target !== null && !(target >= 0)) return { error: "Target must be 0 or more." };

  const service = createAdminClient();
  const { data: member } = await service.from("profiles").select("id, account_type, referral_code, referred_by").eq("id", userId).single();
  if (!member || member.account_type !== "sales") return { error: "Not a sales team member." };

  const update: Record<string, unknown> = { sales_commission_pct: pct };
  if (formData.has("sponsor_id")) {
    const sponsor = await resolveSponsor(formData);
    if ("error" in sponsor) return { error: sponsor.error };
    if (sponsor.id && (await wouldCreateSponsorLoop(userId, sponsor.id))) {
      return { error: "That sponsor is in this member's own team — it would create a loop." };
    }
    update.referred_by = sponsor.id;
  }

  const needsCode = !member.referral_code || regenerate;
  for (let i = 0; i < 5; i++) {
    if (needsCode) update.referral_code = newCode();
    const { error } = await service.from("profiles").update(update).eq("id", userId);
    if (!error) break;
    if (!needsCode || error.code !== "23505" || i === 4) return { error: error.message };
  }

  if (target !== null) {
    const now = new Date();
    const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
    const { error } = await service.from("sales_targets").upsert({ sales_id: userId, period_start: periodStart, target_amount: target }, { onConflict: "sales_id,period_start" });
    if (error) return { error: error.message };
  }

  await logAdminAction(admin.id, "sales.member_update", {
    targetUserId: userId,
    entityType: "sales_member",
    entityId: userId,
    metadata: { pct, target, regenerated: regenerate, sponsor_before: member.referred_by, sponsor_after: update.referred_by ?? member.referred_by },
  });
  revalidatePath("/admin/sales");
  return { success: "Saved." };
}

/** Public base URL for links in e-mails (invite → set password). */
async function appOrigin(): Promise<string> {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000"}`;
}

// Sales Team accounts are created only by an administrator (proposal §4.22
// "The Administrator registers a sales team member"). Supabase e-mails an
// invite; the member opens it, sets their own password on /accept-invite and
// lands on the Sales dashboard. The admin never sees or sets a password.
// The sponsor (whose referral code they joined under) puts them in that
// member's team for multi-level commissions.
export async function addSalesMember(_prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const fullName = String(formData.get("full_name") ?? "").trim().slice(0, 120);
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const mobile = String(formData.get("mobile") ?? "").trim().slice(0, 30);
  const pctRaw = String(formData.get("commission_pct") ?? "").trim();
  const targetRaw = String(formData.get("target") ?? "").trim();

  if (!fullName) return { error: "Enter the member's full name." };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter a valid e-mail address." };
  const pct = pctRaw === "" ? null : Number(pctRaw);
  if (pct !== null && !(pct >= 0 && pct <= 100)) return { error: "Commission must be 0–100%." };
  const target = targetRaw === "" ? null : fromAdmin(Number(targetRaw));
  if (target !== null && !(target >= 0)) return { error: "Target must be 0 or more." };
  const sponsor = await resolveSponsor(formData);
  if ("error" in sponsor) return { error: sponsor.error };
  // Optional: set a temporary password here instead of e-mailing an invite
  // (e.g. testing on localhost, or no e-mail access). They can change it
  // later from Profile & Payouts.
  const tempPassword = String(formData.get("temp_password") ?? "");
  if (tempPassword && tempPassword.length < 8) return { error: "The temporary password must be at least 8 characters." };

  const service = createAdminClient();
  const created = tempPassword
    ? await service.auth.admin.createUser({ email, password: tempPassword, email_confirm: true, user_metadata: { full_name: fullName, mobile } })
    : await service.auth.admin.inviteUserByEmail(email, { data: { full_name: fullName, mobile }, redirectTo: `${await appOrigin()}/accept-invite` });
  if (created.error || !created.data.user) {
    const msg = created.error?.message ?? "Couldn't create the account.";
    return { error: /already been registered|already exists/i.test(msg) ? "An account with this e-mail already exists." : msg };
  }
  const userId = created.data.user.id;

  // The signup trigger created a plain profile; turn it into an active
  // Sales Team account with its own referral code and sponsor (service
  // role — these are privileged fields).
  let setupError: string | null = null;
  for (let i = 0; i < 5; i++) {
    const { error } = await service
      .from("profiles")
      .update({
        account_type: "sales",
        status: "active",
        full_name: fullName,
        mobile: mobile || null,
        referral_code: newCode(),
        sales_commission_pct: pct,
        referred_by: sponsor.id,
      })
      .eq("id", userId);
    setupError = error ? error.message : null;
    if (!error || error.code !== "23505") break;
  }
  if (setupError) return { error: `Invite sent, but setting up the account failed: ${setupError}` };

  if (target !== null) {
    const now = new Date();
    const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
    await service.from("sales_targets").upsert({ sales_id: userId, period_start: periodStart, target_amount: target }, { onConflict: "sales_id,period_start" });
  }

  if (sponsor.id) {
    await notifyUser(sponsor.id, {
      category: "account",
      title: "New member joined your team",
      sub: `${fullName} joined BrandGills under your referral code.`,
      link: "/sales/dashboard",
    });
  }

  await logAdminAction(admin.id, "sales.member_add", { targetUserId: userId, entityType: "sales_member", entityId: userId, notes: email, metadata: { pct, target, sponsor: sponsor.id } });
  revalidatePath("/admin/sales");
  revalidatePath("/admin/users");
  redirect(tempPassword ? "/admin/sales?added=2" : "/admin/sales?added=1");
}

export async function resendSalesInvite(userId: string, _prev: AdminActionState, _formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const service = createAdminClient();
  const { data } = await service.auth.admin.getUserById(userId);
  const user = data.user;
  if (!user?.email) return { error: "User not found." };
  if (user.email_confirmed_at) return { error: "They've already accepted the invite — they can use Forgot password if needed." };

  const { error } = await service.auth.admin.inviteUserByEmail(user.email, { redirectTo: `${await appOrigin()}/accept-invite` });
  if (error) return { error: error.message };
  await logAdminAction(admin.id, "sales.invite_resend", { targetUserId: userId, entityType: "sales_member", entityId: userId });
  return { success: "Invite sent again." };
}

// Records a sale that happened outside the platform checkout (e.g. an
// On-Site Service sold via brandgills.com, or an offline membership sale).
// Team overrides for the seller's uplines are added automatically.
export async function recordReferralSale(_prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const salesId = String(formData.get("sales_id") ?? "");
  const customerName = String(formData.get("customer_name") ?? "").trim();
  const source = String(formData.get("source") ?? "platform");
  const itemType = String(formData.get("item_type") ?? "") as ReferralItemType;
  const itemLabel = String(formData.get("item_label") ?? "").trim();
  const amount = fromAdmin(Number(formData.get("sale_amount")));
  const pctRaw = String(formData.get("commission_pct") ?? "").trim();

  if (!salesId) return { error: "Choose the sales team member." };
  if (!REFERRAL_ITEM_TYPES.includes(itemType)) return { error: "Choose what was sold." };
  if (!itemLabel) return { error: "Describe the item sold." };
  if (!(amount > 0)) return { error: "Enter the sale amount." };
  if (source !== "platform" && source !== "onsite") return { error: "Choose where the sale happened." };
  const pct = pctRaw === "" ? null : Number(pctRaw);
  if (pct !== null && !(pct >= 0 && pct <= 100)) return { error: "Commission must be 0–100%." };

  const result = await recordSaleWithOverrides({
    salesId,
    customerName: customerName || null,
    source,
    itemType,
    itemLabel,
    saleAmount: amount,
    commissionPct: pct,
    createdBy: admin.id,
  });
  if (result.error) return { error: result.error };

  await logAdminAction(admin.id, "sales.record_sale", {
    targetUserId: salesId,
    entityType: "referral_sale",
    entityId: result.saleId,
    metadata: { amount, direct: result.directCommission, overrides: result.overrides },
  });
  revalidatePath("/admin/sales");
  const teamNote = result.overrides.length ? ` + ${result.overrides.length} team override${result.overrides.length === 1 ? "" : "s"}` : "";
  return { success: `Sale recorded — ${fmtAdmin(result.directCommission ?? 0)} commission${teamNote}, pending approval.` };
}

const NEXT_STATUS: Record<string, { from: string[]; stamp?: "approved_at" | "paid_at"; title: string }> = {
  approved: { from: ["pending"], stamp: "approved_at", title: "Commission approved" },
  paid: { from: ["approved"], stamp: "paid_at", title: "Commission paid" },
  rejected: { from: ["pending", "approved"], title: "Commission rejected" },
  cancelled: { from: ["pending", "approved"], title: "Sale cancelled" },
};

export async function setReferralStatus(saleId: string, status: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const rule = NEXT_STATUS[status];
  if (!rule) return { error: "Unknown action." };
  const note = String(formData.get("note") ?? "").trim();

  const supabase = await createClient();
  const { data: sale } = await supabase.from("referral_sales").select("id, sales_id, status, item_label, commission_amount, level").eq("id", saleId).single();
  if (!sale) return { error: "Sale not found." };
  if (!rule.from.includes(sale.status)) return { error: `Can't mark a ${sale.status} commission as ${status}.` };

  const update: Record<string, unknown> = { status };
  if (rule.stamp) update[rule.stamp] = new Date().toISOString();
  if (note) update.note = note;
  const { error } = await supabase.from("referral_sales").update(update).eq("id", saleId);
  if (error) return { error: error.message };

  // Rejecting / cancelling a direct sale voids the team overrides it
  // generated (they were earned on a sale that no longer counts).
  let voided = 0;
  if ((status === "rejected" || status === "cancelled") && sale.level === 0) {
    const { data: overrides } = await supabase
      .from("referral_sales")
      .update({ status, note: `Source sale ${status}${note ? `: ${note}` : ""}` })
      .eq("source_sale_id", saleId)
      .in("status", ["pending", "approved"])
      .select("id");
    voided = overrides?.length ?? 0;
  }

  await logAdminAction(admin.id, `sales.commission_${status}`, {
    targetUserId: sale.sales_id,
    entityType: "referral_sale",
    entityId: saleId,
    notes: note || null,
    metadata: { amount: sale.commission_amount, overrides_voided: voided },
  });
  await notifyUser(sale.sales_id, {
    category: "payment",
    title: rule.title,
    sub: `${sale.item_label} — ${await fmtForProfile(sale.sales_id, Number(sale.commission_amount))}${note ? ` (${note})` : ""}`,
    link: "/sales/dashboard",
  });
  revalidatePath("/admin/sales");
  return { success: `${rule.title}.${voided ? ` ${voided} team override${voided === 1 ? "" : "s"} also ${status}.` : ""}` };
}

// -----------------------------------------------------------------------
// Team requests from the Sales portal ("add someone to my team"). Approving
// invites the person exactly like "Add team member", with the requester as
// their sponsor; rejecting just closes the request. Either way the
// requester is notified.
// -----------------------------------------------------------------------
export async function handleMemberRequest(requestId: string, approve: boolean, _prev: AdminActionState, _formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const service = createAdminClient();
  const { data: req } = await service.from("sales_member_requests").select("id, sponsor_id, full_name, email, mobile, status").eq("id", requestId).maybeSingle();
  if (!req) return { error: "Request not found." };
  if (req.status !== "pending") return { error: "This request was already handled." };

  let newMemberId: string | null = null;
  if (approve) {
    const { data: invited, error: inviteError } = await service.auth.admin.inviteUserByEmail(req.email, {
      data: { full_name: req.full_name, mobile: req.mobile ?? "" },
      redirectTo: `${await appOrigin()}/accept-invite`,
    });
    if (inviteError || !invited.user) {
      const msg = inviteError?.message ?? "Invite failed.";
      return { error: /already been registered|already exists/i.test(msg) ? "An account with this e-mail already exists." : msg };
    }
    newMemberId = invited.user.id;
    let setupError: string | null = null;
    for (let i = 0; i < 5; i++) {
      const { error } = await service
        .from("profiles")
        .update({ account_type: "sales", status: "active", full_name: req.full_name, mobile: req.mobile || null, referral_code: newCode(), referred_by: req.sponsor_id })
        .eq("id", newMemberId);
      setupError = error ? error.message : null;
      if (!error || error.code !== "23505") break;
    }
    if (setupError) return { error: `Invite sent, but setting up the account failed: ${setupError}` };
  }

  await service
    .from("sales_member_requests")
    .update({ status: approve ? "approved" : "rejected", handled_at: new Date().toISOString(), handled_by: admin.id, new_member_id: newMemberId })
    .eq("id", requestId);
  await notifyUser(req.sponsor_id, {
    category: "account",
    title: approve ? "Team member approved" : "Team request not approved",
    sub: approve ? `${req.full_name} has been invited and joins your team.` : `Your request to add ${req.full_name} wasn't approved.`,
    link: "/sales/team",
  });
  await logAdminAction(admin.id, approve ? "sales.request_approve" : "sales.request_reject", {
    targetUserId: newMemberId ?? req.sponsor_id,
    entityType: "sales_member_request",
    entityId: requestId,
    notes: req.email,
  });
  revalidatePath("/admin/sales");
  return { success: approve ? `Invite sent to ${req.email}.` : "Request rejected." };
}

// -----------------------------------------------------------------------
// Active / inactive switch on the Team Members table. Inactive members
// can't sign in and don't earn team overrides (their level still counts,
// so everyone above keeps their normal depth — see sales-commission.ts).
// -----------------------------------------------------------------------
export async function setSalesMemberActive(userId: string, active: boolean): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const service = createAdminClient();
  const { data: member } = await service.from("profiles").select("id, account_type, status").eq("id", userId).maybeSingle();
  if (!member || member.account_type !== "sales") return { error: "Sales member not found." };
  const status = active ? "active" : "deactivated";
  if (member.status === status) return { success: "No change." };
  const { error } = await service
    .from("profiles")
    .update({ status, status_reason: active ? null : "Deactivated from the Sales Team page" })
    .eq("id", userId);
  if (error) return { error: error.message };
  await logAdminAction(admin.id, active ? "sales.member_activate" : "sales.member_deactivate", {
    targetUserId: userId,
    entityType: "sales_member",
    entityId: userId,
    metadata: { before: member.status, after: status },
  });
  revalidatePath("/admin/sales");
  return { success: active ? "Member activated." : "Member deactivated." };
}

// -----------------------------------------------------------------------
// Set a sign-in password for a sales member directly (skips the e-mail
// invite — e.g. the invite link points at a domain that isn't live yet).
// Also confirms their e-mail so they can sign in immediately.
// -----------------------------------------------------------------------
export async function setSalesMemberPassword(userId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("password_confirm") ?? "");
  if (password.length < 8) return { error: "Use at least 8 characters." };
  if (password !== confirm) return { error: "The two passwords don't match." };
  const service = createAdminClient();
  const { data: member } = await service.from("profiles").select("id, account_type").eq("id", userId).maybeSingle();
  if (!member || member.account_type !== "sales") return { error: "Sales member not found." };
  const { error } = await service.auth.admin.updateUserById(userId, { password, email_confirm: true });
  if (error) return { error: error.message };
  await logAdminAction(admin.id, "sales.member_password", { targetUserId: userId, entityType: "sales_member", entityId: userId });
  revalidatePath("/admin/sales");
  return { success: "Password set — they can sign in now and change it from Profile & Payouts." };
}
