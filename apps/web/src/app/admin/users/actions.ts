"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { notifyUser } from "@/lib/admin/notify";
import { verifiedCreatorNotice } from "@/lib/verified-notice";
import { dashboardPathFor, type AccountStatus, type AccountType, type Profile } from "@brandgills/shared";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { fromAdmin } from "@/lib/format";
import { sendPasswordResetLinkTo, setTemporaryPassword } from "@/lib/password-reset";
import { startTrial } from "@/lib/trial";

// Every status change an admin can make, and which statuses it's valid from
// (proposal §4.1: approve, reject, suspend, request info, deactivate).
const TRANSITIONS: Record<string, { to: AccountStatus; from: AccountStatus[]; label: string }> = {
  approve: { to: "active", from: ["pending_approval", "pending_verification", "rejected"], label: "approved" },
  reject: { to: "rejected", from: ["pending_approval", "pending_verification"], label: "rejected" },
  suspend: { to: "suspended", from: ["active"], label: "suspended" },
  reactivate: { to: "active", from: ["suspended", "deactivated"], label: "reactivated" },
  deactivate: { to: "deactivated", from: ["active", "suspended", "pending_approval", "rejected"], label: "deactivated" },
};

const USER_MESSAGES: Record<string, { title: string; body: string }> = {
  approve: { title: "Your account has been approved", body: "Welcome to BrandGills — your account is now active. Sign in to get started." },
  reject: { title: "Your registration was not approved", body: "We couldn't approve your BrandGills registration." },
  suspend: { title: "Your account has been suspended", body: "Your BrandGills account has been temporarily suspended." },
  reactivate: { title: "Your account has been reactivated", body: "Your BrandGills account is active again." },
  deactivate: { title: "Your account has been deactivated", body: "Your BrandGills account has been deactivated." },
};

async function loadTarget(userId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("*").eq("id", userId).single<Profile>();
  return data;
}

function revalidateUser(userId: string) {
  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${userId}`);
  revalidatePath("/admin/approvals");
  revalidatePath("/admin/dashboard");
}

export async function changeAccountStatus(userId: string, transition: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const rule = TRANSITIONS[transition];
  if (!rule) return { error: "Unknown action." };
  if (userId === admin.id) return { error: "You can't change the status of your own account." };

  const target = await loadTarget(userId);
  if (!target) return { error: "User not found." };
  if (target.account_type === "admin") return { error: "Administrator accounts can't be changed from here." };
  if (!rule.from.includes(target.status)) return { error: `Can't ${transition} an account that is ${target.status.replace(/_/g, " ")}.` };

  const reason = String(formData.get("reason") ?? "").trim();
  if ((transition === "reject" || transition === "suspend") && !reason) return { error: "Add a reason — it's shown to the user." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ status: rule.to, status_reason: rule.to === "active" ? null : reason || null })
    .eq("id", userId);
  if (error) return { error: error.message };

  await logAdminAction(admin.id, `user.${transition}`, {
    targetUserId: userId,
    entityType: "profile",
    entityId: userId,
    notes: reason || null,
    metadata: { from: target.status, to: rule.to },
  });

  // Admin → Trial Version: approved accounts get their free trial now (if it starts at sign-up or approval).
  if (transition === "approve") await startTrial(userId, "approval");

  const msg = USER_MESSAGES[transition];
  await notifyUser(userId, {
    category: "account",
    title: msg.title,
    sub: reason || msg.body,
    link: dashboardPathFor(target.account_type as AccountType),
    emailSubject: `BrandGills: ${msg.title}`,
    emailBody: `${msg.body}${reason ? `\n\nReason: ${reason}` : ""}`,
  });

  revalidateUser(userId);
  return { success: `Account ${rule.label}.` };
}

// "Request additional information" (§4.1): keeps the account pending but
// records what's missing — shown on the user's Pending Approval screen and
// sent by e-mail.
export async function requestMoreInfo(userId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const note = String(formData.get("note") ?? "").trim();
  if (!note) return { error: "Describe what information is needed." };

  const target = await loadTarget(userId);
  if (!target) return { error: "User not found." };
  if (target.status !== "pending_approval") return { error: "Only accounts pending approval can be asked for more information." };

  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ status_reason: note }).eq("id", userId);
  if (error) return { error: error.message };

  await logAdminAction(admin.id, "user.request_info", { targetUserId: userId, entityType: "profile", entityId: userId, notes: note });
  await notifyUser(userId, {
    category: "account",
    title: "More information needed for your account",
    sub: note,
    link: "/pending-approval",
    emailSubject: "BrandGills: more information needed to approve your account",
    emailBody: `Our team needs a little more information before approving your account:\n\n${note}\n\nReply to this e-mail or update your details and we'll take another look.`,
  });

  revalidateUser(userId);
  return { success: "Request sent to the user." };
}

// Manual wallet adjustment / refund (§4.11 "Support refund requests and
// payment reversals"). Goes through the ledger so the cached balance is
// updated by the same trigger as every other transaction.
export async function adjustWallet(userId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const kind = String(formData.get("kind") ?? "adjustment");
  // A refund always returns money to the user.
  const direction = kind === "refund" ? "credit" : String(formData.get("direction") ?? "");
  // Entered in the admin currency (AED); stored in INR.
  const amount = fromAdmin(Number(formData.get("amount")));
  const reason = String(formData.get("reason") ?? "").trim();
  if (direction !== "credit" && direction !== "debit") return { error: "Choose credit or debit." };
  if (!(amount > 0)) return { error: "Enter an amount greater than zero." };
  if (!reason) return { error: "A reason is required for every manual adjustment." };

  const target = await loadTarget(userId);
  if (!target) return { error: "User not found." };
  if (direction === "debit" && amount > Number(target.wallet_balance ?? 0)) {
    return { error: "That would take the wallet below zero." };
  }

  const type = kind === "refund" ? "refund" : direction === "credit" ? "admin_credit" : "admin_debit";
  const supabase = await createClient();
  const { error } = await supabase.from("wallet_transactions").insert({
    profile_id: userId,
    type,
    description: `${kind === "refund" ? "Refund" : "Adjustment by BrandGills"}: ${reason}`,
    amount,
    direction,
  });
  if (error) return { error: error.message };

  await logAdminAction(admin.id, `wallet.${type}`, { targetUserId: userId, entityType: "wallet", entityId: userId, notes: reason, metadata: { amount, direction } });
  await notifyUser(userId, {
    category: "payment",
    title: kind === "refund" ? "Refund issued to your wallet" : "Your wallet balance was adjusted",
    sub: reason,
    link: `/${target.account_type}/wallet`,
  });

  revalidateUser(userId);
  revalidatePath("/admin/transactions");
  return { success: "Wallet updated." };
}

export async function adjustCredits(userId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const direction = String(formData.get("direction") ?? "");
  const amount = Math.floor(Number(formData.get("amount")));
  const reason = String(formData.get("reason") ?? "").trim();
  if (direction !== "credit" && direction !== "debit") return { error: "Choose add or remove." };
  if (!(amount > 0)) return { error: "Enter a whole number of credits." };
  if (!reason) return { error: "A reason is required for every manual adjustment." };

  const target = await loadTarget(userId);
  if (!target) return { error: "User not found." };
  if (direction === "debit" && amount > Number(target.credits ?? 0)) return { error: "The user doesn't have that many credits." };

  const supabase = await createClient();
  const { error } = await supabase.from("credit_transactions").insert({
    profile_id: userId,
    type: direction === "credit" ? "admin_grant" : "admin_deduction",
    description: `Adjustment by BrandGills: ${reason}`,
    amount,
    direction,
  });
  if (error) return { error: error.message };

  await logAdminAction(admin.id, `credits.${direction === "credit" ? "grant" : "deduct"}`, {
    targetUserId: userId,
    entityType: "credits",
    entityId: userId,
    notes: reason,
    metadata: { amount },
  });
  await notifyUser(userId, {
    category: "payment",
    title: direction === "credit" ? `${amount} credits added to your account` : `${amount} credits removed from your account`,
    sub: reason,
    link: `/${target.account_type}/wallet`,
  });

  revalidateUser(userId);
  return { success: "Credits updated." };
}

export async function assignMembership(userId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const planId = String(formData.get("plan_id") ?? "");
  const grantCredits = formData.get("grant_credits") === "on";
  const supabase = await createClient();

  if (!planId) {
    const { error } = await supabase.from("profiles").update({ membership_plan: null, membership_expires_at: null }).eq("id", userId);
    if (error) return { error: error.message };
    await logAdminAction(admin.id, "membership.remove", { targetUserId: userId, entityType: "membership", entityId: userId });
    revalidateUser(userId);
    return { success: "Membership removed." };
  }

  const target = await loadTarget(userId);
  if (!target) return { error: "User not found." };
  const { data: plan } = await supabase.from("membership_plans").select("id, name, duration_days, credits_included").eq("id", planId).single();
  if (!plan) return { error: "Plan not found." };

  const expires = new Date(Date.now() + plan.duration_days * 86_400_000).toISOString();
  const { error } = await supabase.from("profiles").update({ membership_plan: plan.name, membership_expires_at: expires }).eq("id", userId);
  if (error) return { error: error.message };

  // Admin-assigned plans are complimentary — recorded at 0 so they don't
  // inflate membership revenue.
  await supabase.from("membership_subscriptions").insert({
    profile_id: userId,
    plan_id: plan.id,
    plan_name: plan.name,
    price_inr: 0,
    expires_at: expires,
    source: "admin",
  });

  if (grantCredits && plan.credits_included > 0) {
    await supabase.from("credit_transactions").insert({
      profile_id: userId,
      type: "membership_credits",
      description: `${plan.name} membership — included credits`,
      amount: plan.credits_included,
      direction: "credit",
    });
  }

  await logAdminAction(admin.id, "membership.assign", {
    targetUserId: userId,
    entityType: "membership",
    entityId: plan.id,
    metadata: { plan: plan.name, expires, credits_granted: grantCredits ? plan.credits_included : 0 },
  });
  await notifyUser(userId, {
    category: "payment",
    title: `${plan.name} membership activated`,
    sub: `Valid until ${new Date(expires).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}.`,
    link: `/${target.account_type}/wallet`,
  });

  revalidateUser(userId);
  return { success: `${plan.name} assigned.` };
}

// Verified badge and "Featured" placement (§4.3, §4.15). Only admins can
// flip these — enforced by the creator_profiles guard trigger as well.
export async function setCreatorFlags(userId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const verified = formData.get("verified") === "on";
  const featured = formData.get("featured") === "on";
  const isPublic = formData.get("is_public") === "on";

  const supabase = await createClient();
  const { data: before } = await supabase.from("creator_profiles").select("verified, featured, is_public").eq("profile_id", userId).single();
  if (!before) return { error: "This user has no creator profile yet." };

  const update: Record<string, unknown> = { verified, featured, is_public: isPublic };
  if (verified && !before.verified) update.verification_status = "verified";
  // Position among the featured (1 = first; migration 0112). Only changed when
  // the form has the field (Visibility & badges), and cleared when unfeatured.
  if (!featured) update.featured_rank = null;
  else if (formData.has("position")) {
    const raw = String(formData.get("position") ?? "").trim();
    const n = Number(raw);
    if (raw !== "" && !(Number.isInteger(n) && n >= 1 && n <= 999)) return { error: "Position has to be a whole number from 1 to 999, or empty." };
    update.featured_rank = raw === "" ? null : n;
  }

  let { error } = await supabase.from("creator_profiles").update(update).eq("profile_id", userId);
  if (error && /featured_rank/.test(error.message)) {
    delete update.featured_rank;
    ({ error } = await supabase.from("creator_profiles").update(update).eq("profile_id", userId));
  }
  if (error) return { error: error.message };

  await logAdminAction(admin.id, "creator.flags", { targetUserId: userId, entityType: "creator_profile", entityId: userId, metadata: { before, after: update } });
  if (verified && !before.verified) {
    await notifyUser(userId, verifiedCreatorNotice());
  }

  revalidateUser(userId);
  revalidatePath("/admin/reviews");
  return { success: "Creator profile updated." };
}

// ---------------------------------------------------------------------------
// Passwords: one click from the user's page, for creators, brands, agencies
// and sales members (never for other admins).
// ---------------------------------------------------------------------------

export type PasswordActionState = { error?: string; success?: string; secret?: { label: string; value: string } } | undefined;

async function passwordTarget(userId: string): Promise<{ adminId: string; target: Profile } | { error: string }> {
  const admin = await requireRole("admin");
  if (userId === admin.id) return { error: "Change your own password from your profile." };
  const target = await loadTarget(userId);
  if (!target) return { error: "User not found." };
  if (target.account_type === "admin") return { error: "Administrator passwords can't be reset from here." };
  return { adminId: admin.id, target };
}

/** E-mails the user a link to choose a new password. */
export async function adminSendResetLink(userId: string): Promise<PasswordActionState> {
  const t = await passwordTarget(userId);
  if ("error" in t) return { error: t.error };
  const res = await sendPasswordResetLinkTo(userId);
  if (!res.ok) return { error: res.error };
  await logAdminAction(t.adminId, "password_reset_link", { targetUserId: userId, entityType: "profile", entityId: userId, notes: res.emailed ? "E-mailed" : "Shown to admin" });
  if (res.emailed) return { success: `Reset link e-mailed to ${res.email}.` };
  return { success: `The e-mail couldn't be sent. Send this link to ${res.email} yourself (it works once):`, secret: { label: "Reset link", value: res.link ?? "" } };
}

/** Sets a one-time password, e-mails it, and makes the user choose their own at the next sign-in. */
export async function adminSetTemporaryPassword(userId: string): Promise<PasswordActionState> {
  const t = await passwordTarget(userId);
  if ("error" in t) return { error: t.error };
  const res = await setTemporaryPassword(userId);
  if (!res.ok) return { error: res.error };
  await logAdminAction(t.adminId, "password_temporary", { targetUserId: userId, entityType: "profile", entityId: userId, notes: res.emailed ? "E-mailed" : "Shown to admin" });
  if (res.emailed) return { success: `New one-time password e-mailed to ${res.email}. They'll choose their own when they sign in.` };
  return {
    success: `Password changed, but the e-mail couldn't be sent. Give ${res.email} this one-time password yourself; they'll choose their own when they sign in:`,
    secret: { label: "One-time password", value: res.password ?? "" },
  };
}
