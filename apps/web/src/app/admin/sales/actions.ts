"use server";

import { customReferralCode, newReferralCode } from "@/lib/sales-agents";
import { normalizeReferralCode, referralCodeVariants } from "@/lib/referral";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { inviteByEmail, resendInvite } from "@/lib/auth-mail";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { notifyUser } from "@/lib/admin/notify";
import { recordSaleWithOverrides, wouldCreateSponsorLoop } from "@/lib/sales-commission";
import { FRANCHISE_LABEL, REFERRAL_ITEM_TYPES, adminCanAccess, type ReferralItemType } from "@brandgills/shared";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { fmtAdmin, fromAdmin } from "@/lib/format";
import { fmtForProfile } from "@/lib/profile-currency";
import { isMobileTaken, mobileDigits } from "@/lib/mobile";
import { AUTO_DEACTIVATE_CHOICES, autoDeactivateDaysOf } from "@/lib/sales-auto-deactivate";
import { STATES_BY_COUNTRY, parseLocation } from "@/lib/geo-regions";
import { franchiseArea, franchiseTitle, parseFranchiseForm, saveFranchiseRole, type FranchiseInput } from "@/lib/franchise";

// ---------------------------------------------------------------------------
// A sales member's location (country and state are required) and their monthly
// target with its note and offer banner.
// ---------------------------------------------------------------------------
const MAX_OFFER_BANNER = 3 * 1024 * 1024;

type MemberLocation = { country: string; state: string; city: string; text: string };

/** The "City, State, Country" text from the form's location picker, split into its parts. */
function memberLocation(formData: FormData): MemberLocation | { error: string } {
  const text = String(formData.get("location") ?? "").trim();
  const place = parseLocation(text);
  if (!place.country) return { error: "Select the member's country." };
  if ((STATES_BY_COUNTRY[place.country] ?? []).length > 0 && !place.state) return { error: "Select the member's state." };
  return { country: place.country, state: place.state ?? "", city: place.city ?? "", text };
}

async function uploadOfferBanner(file: FormDataEntryValue | null, memberId: string): Promise<string | null | { error: string }> {
  if (!(file instanceof File) || file.size === 0) return null;
  if (!file.type.startsWith("image/")) return { error: "The offer banner must be an image." };
  if (file.size > MAX_OFFER_BANNER) return { error: "The offer banner must be under 3MB." };
  const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `sales-offers/${memberId}-${Date.now()}.${ext}`;
  const storage = createAdminClient().storage.from("campaign-media");
  const { error } = await storage.upload(path, file, { contentType: file.type, upsert: true });
  if (error) return { error: `Couldn't upload the banner: ${error.message}` };
  return storage.getPublicUrl(path).data.publicUrl;
}

/** This month's target, plus the note and offer banner the member sees next to it. */
async function saveTarget(
  service: ReturnType<typeof createAdminClient>,
  userId: string,
  input: { target: number | null; formData: FormData },
): Promise<{ error: string } | null> {
  const note = String(input.formData.get("target_note") ?? "").trim().slice(0, 600);
  const banner = input.formData.get("target_banner");
  const removeBanner = input.formData.get("remove_banner") === "on";
  const hasBanner = banner instanceof File && banner.size > 0;
  if (input.target === null && !note && !hasBanner && !removeBanner) return null;

  const now = new Date();
  const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  const uploaded = await uploadOfferBanner(banner, userId);
  if (uploaded && typeof uploaded === "object") return uploaded;

  const row: Record<string, unknown> = { sales_id: userId, period_start: periodStart, note: note || null };
  if (typeof uploaded === "string") row.banner_url = uploaded;
  else if (removeBanner) row.banner_url = null;
  if (input.target !== null) row.target_amount = input.target;
  else {
    const { data: existing } = await service.from("sales_targets").select("id").eq("sales_id", userId).eq("period_start", periodStart).maybeSingle();
    if (!existing) return { error: "Set this month's target amount first, then add the note or banner." };
  }
  const { error } = await service.from("sales_targets").upsert(row, { onConflict: "sales_id,period_start" });
  return error ? { error: error.message.includes("note") || error.message.includes("banner_url") ? "Targets need migration 0077 (note and banner) in Supabase." : error.message } : null;
}

// ---------------------------------------------------------------------------
// The Role section: State / Country Franchise Partner (lib/franchise.ts).
// ---------------------------------------------------------------------------
const FRANCHISE_PATHS = ["/admin/users/state-partners", "/admin/users/country-partners", "/admin/users/sales"];

/** Saves a member's franchise role, logs it, and tells the people it affects. Returns an error message or null. */
async function applyFranchiseRole(adminId: string, userId: string, input: FranchiseInput): Promise<string | null> {
  const result = await saveFranchiseRole(userId, input, adminId);
  if ("error" in result) return result.error;
  const { before, replaced } = result;
  const after = input.kind ? { kind: input.kind, country: input.country, state: input.state, commission_pct: input.pct } : null;
  const same = before && after && before.kind === after.kind && before.country === after.country && (before.state ?? null) === after.state && Number(before.commission_pct) === after.commission_pct;
  if (same || (!before && !after)) return null;

  await logAdminAction(adminId, after ? "sales.franchise_set" : "sales.franchise_remove", {
    targetUserId: userId,
    entityType: "franchise_partner",
    entityId: userId,
    metadata: { before: before ? { kind: before.kind, country: before.country, state: before.state, pct: Number(before.commission_pct) } : null, after, replaced: replaced?.profile_id ?? null },
  });
  if (after) {
    await notifyUser(userId, {
      category: "account",
      title: `You're now the ${franchiseTitle(after)}`,
      sub: `You earn ${after.commission_pct}% on every sale by the sales members in ${franchiseArea(after)} — on top of your own commission.`,
      link: "/sales/commissions",
    });
  } else if (before) {
    await notifyUser(userId, { category: "account", title: "Franchise role removed", sub: `You're no longer the ${franchiseTitle(before)}. Your own commission is unchanged.`, link: "/sales/dashboard" });
  }
  if (replaced) {
    await logAdminAction(adminId, "sales.franchise_remove", { targetUserId: replaced.profile_id, entityType: "franchise_partner", entityId: replaced.profile_id, notes: "Area moved to another member", metadata: { before: { kind: replaced.kind, country: replaced.country, state: replaced.state, pct: Number(replaced.commission_pct) }, to: userId } });
    await notifyUser(replaced.profile_id, { category: "account", title: "Franchise role moved", sub: `${franchiseArea(replaced)} has a new ${FRANCHISE_LABEL[replaced.kind]}. Your own commission and earnings so far are unchanged.`, link: "/sales/dashboard" });
  }
  for (const p of FRANCHISE_PATHS) revalidatePath(p);
  return null;
}

/** Franchise roles are commission, so only admins who can manage Sales (finance, super) change them. */
const canManageFranchise = (admin: { admin_role?: string | null }) => adminCanAccess((admin.admin_role ?? null) as Parameters<typeof adminCanAccess>[0], "/admin/sales");

/** Franchise Partners page → "Add": give an existing sales member a State or Country area. */
export async function assignFranchisePartner(_prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  if (!canManageFranchise(admin)) return { error: "Only Finance admins can change franchise roles." };
  const memberId = String(formData.get("member_id") ?? "");
  if (!memberId) return { error: "Choose the sales member." };
  const { data: member } = await createAdminClient().from("profiles").select("id, account_type").eq("id", memberId).maybeSingle();
  if (!member || member.account_type !== "sales") return { error: "That isn't a sales team member." };
  const input = parseFranchiseForm(formData);
  if (!input || "error" in input) return { error: input?.error ?? "Choose the role." };
  if (!input.kind) return { error: "Choose State or Country Franchise Partner." };
  const targetRaw = String(formData.get("target") ?? "").trim();
  const target = targetRaw === "" ? null : fromAdmin(Number(targetRaw));
  if (target !== null && !(target >= 0)) return { error: "Target must be 0 or more." };
  const error = await applyFranchiseRole(admin.id, memberId, input);
  if (error) return { error };
  // This month's target, with its reward image and notes (counts every sale in their area).
  const targetError = await saveTarget(createAdminClient(), memberId, { target, formData });
  if (targetError) return { error: `Role saved, but the target wasn't: ${targetError.error}` };
  revalidatePath("/admin/sales");
  // From the drawer on the Franchise Partners page: stay there (it closes the drawer itself).
  if (formData.get("stay") === "1") return { success: `Saved — ${FRANCHISE_LABEL[input.kind]} for ${franchiseArea(input)}.` };
  redirect(`/admin/users/${input.kind}-partners?saved=1`);
}

/** Takes away a member's franchise role. They stay a sales member with their own commission. */
export async function removeFranchiseRole(userId: string, _prev: AdminActionState, _formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  if (!canManageFranchise(admin)) return { error: "Only Finance admins can change franchise roles." };
  const error = await applyFranchiseRole(admin.id, userId, { kind: null });
  return error ? { error } : { success: "Franchise role removed — they're a sales member with their own commission." };
}

/** Admin → Sales Team → Targets: this month's target for one member, from the Targets list. Empty or 0 = no target. */
export async function setMemberTarget(userId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  if (!canManageFranchise(admin)) return { error: "Only admins who manage the sales team can set targets." };
  const service = createAdminClient();
  const { data: member } = await service.from("profiles").select("id, account_type").eq("id", userId).maybeSingle();
  if (!member || member.account_type !== "sales") return { error: "That isn't a sales team member." };
  const raw = String(formData.get("target") ?? "").trim();
  const amount = raw === "" ? 0 : Number(raw);
  if (!Number.isFinite(amount) || amount < 0) return { error: "Enter 0 or more." };
  const now = new Date();
  const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  if (amount === 0) {
    const { error } = await service.from("sales_targets").delete().eq("sales_id", userId).eq("period_start", periodStart);
    if (error) return { error: error.message };
  } else {
    const { error } = await service.from("sales_targets").upsert({ sales_id: userId, period_start: periodStart, target_amount: fromAdmin(amount) }, { onConflict: "sales_id,period_start" });
    if (error) return { error: error.message };
  }
  await logAdminAction(admin.id, "sales.target_set", { targetUserId: userId, entityType: "sales_member", entityId: userId, metadata: { period: periodStart, target: amount ? fromAdmin(amount) : null } });
  revalidatePath("/admin/sales", "layout");
  revalidatePath("/sales", "layout");
  return { success: amount ? "Target saved." : "Target removed." };
}

// Sales team administration (§4.22): members + their sponsor (upline),
// referral codes, commission rules, targets, and the approve → pay
// commission workflow. Team (multi-level) overrides: lib/sales-commission.ts.

// Referral codes come from the member's username or first name (lib/sales-agents.ts).
const newCode = (name?: string | null, attempt = 0) => newReferralCode(name, attempt);

/** A custom code the admin typed, if any: checked and free (with or without a dash), or the reason it can't be used. */
async function customCodeFrom(fd: FormData, selfId: string | null): Promise<{ code: string | null } | { error: string }> {
  const raw = String(fd.get("custom_code") ?? "").trim();
  if (!raw) return { code: null };
  const custom = customReferralCode(raw);
  if ("error" in custom) return custom;
  let q = createAdminClient().from("profiles").select("id").in("referral_code", referralCodeVariants(custom.code)).limit(1);
  if (selfId) q = q.neq("id", selfId);
  const { data } = await q;
  if (data?.length) return { error: `The referral code ${custom.code} is already used by someone else. Try another.` };
  return { code: custom.code };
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
    const { data } = await service.from("profiles").select("id").in("referral_code", referralCodeVariants(code)).eq("account_type", "sales").limit(1).maybeSingle();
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
  const franchise = parseFranchiseForm(formData);
  if (franchise && "error" in franchise) return { error: franchise.error };

  const service = createAdminClient();
  const { data: member } = await service.from("profiles").select("id, account_type, status, referral_code, referred_by, metadata, username, full_name").eq("id", userId).single();
  if (!member || member.account_type !== "sales") return { error: "Not a sales team member." };

  const update: Record<string, unknown> = { sales_commission_pct: pct };
  if (formData.has("location")) {
    const place = memberLocation(formData);
    if ("error" in place) return { error: place.error };
    update.country = place.country;
    update.metadata = { ...((member.metadata as Record<string, unknown> | null) ?? {}), state: place.state, city: place.city, location: place.text };
  }
  if (formData.has("sponsor_id")) {
    const sponsor = await resolveSponsor(formData);
    if ("error" in sponsor) return { error: sponsor.error };
    if (sponsor.id && (await wouldCreateSponsorLoop(userId, sponsor.id))) {
      return { error: "That sponsor is in this member's own team — it would create a loop." };
    }
    update.referred_by = sponsor.id;
  }

  // The member's own client discount (or back to the platform default).
  if (formData.has("discount_mode")) {
    const mode = String(formData.get("discount_mode") ?? "default");
    const raw = Number(String(formData.get("discount_value") ?? "").trim());
    const meta = { ...((update.metadata as Record<string, unknown> | undefined) ?? (member.metadata as Record<string, unknown> | null) ?? {}) };
    if (mode === "percent" || mode === "fixed") {
      if (!(raw >= 0)) return { error: "Enter the discount amount." };
      if (mode === "percent" && raw > 90) return { error: "A percentage discount can be at most 90%." };
      meta.referral_discount = { type: mode, value: mode === "fixed" ? fromAdmin(raw) : raw };
    } else delete meta.referral_discount;
    update.metadata = meta;
  }

  // Account status, and "deactivate after N days without a new sale" (this member only).
  // Changing the days or activating the account starts the days again from today.
  const wasActive = member.status === "active";
  let statusAfter = member.status as string | null;
  if (formData.has("auto_deactivate_days") || formData.has("account_status")) {
    const meta = { ...((update.metadata as Record<string, unknown> | undefined) ?? (member.metadata as Record<string, unknown> | null) ?? {}) };
    const nowIso = new Date().toISOString();
    if (formData.has("auto_deactivate_days")) {
      const days = Number(formData.get("auto_deactivate_days") ?? 0);
      if (!(AUTO_DEACTIVATE_CHOICES as readonly number[]).includes(days)) return { error: "Choose after how many days, or Never." };
      if (days !== autoDeactivateDaysOf(member.metadata)) meta.active_since = nowIso;
      if (days) meta.auto_deactivate_days = days;
      else delete meta.auto_deactivate_days;
    }
    if (formData.has("account_status")) {
      const wantActive = formData.get("account_status") === "active";
      if (wantActive && !wasActive) {
        update.status = "active";
        update.status_reason = null;
        meta.active_since = nowIso;
        delete meta.auto_deactivated_at;
        statusAfter = "active";
      } else if (!wantActive && wasActive) {
        update.status = "deactivated";
        update.status_reason = "Deactivated by the admin";
        statusAfter = "deactivated";
      }
    }
    update.metadata = meta;
  }

  const custom = await customCodeFrom(formData, userId);
  if ("error" in custom) return { error: custom.error };
  if (custom.code && custom.code !== member.referral_code) update.referral_code = custom.code;
  const needsCode = !custom.code && (!member.referral_code || regenerate);
  // A replaced code is kept, so links already shared with it still bring clients to this member.
  if (member.referral_code && (needsCode || update.referral_code)) {
    const meta = { ...((update.metadata as Record<string, unknown> | undefined) ?? (member.metadata as Record<string, unknown> | null) ?? {}) };
    const before = Array.isArray(meta.previous_referral_codes) ? (meta.previous_referral_codes as string[]) : [];
    const old = normalizeReferralCode(member.referral_code);
    meta.previous_referral_codes = [...before.filter((c) => c !== old), old].slice(-10);
    update.metadata = meta;
  }
  for (let i = 0; i < 5; i++) {
    if (needsCode) update.referral_code = newCode(member.username || member.full_name, i);
    const { error } = await service.from("profiles").update(update).eq("id", userId);
    if (!error) break;
    if (!needsCode || error.code !== "23505" || i === 4) return { error: error.message };
  }

  const targetError = await saveTarget(service, userId, { target, formData });
  if (targetError) return { error: targetError.error };
  if (franchise) {
    const franchiseError = await applyFranchiseRole(admin.id, userId, franchise);
    if (franchiseError) return { error: `Saved, except the role: ${franchiseError}` };
  }

  await logAdminAction(admin.id, "sales.member_update", {
    targetUserId: userId,
    entityType: "sales_member",
    entityId: userId,
    metadata: {
      pct,
      target,
      regenerated: regenerate,
      sponsor_before: member.referred_by,
      sponsor_after: update.referred_by ?? member.referred_by,
      status_before: member.status,
      status_after: statusAfter,
      auto_deactivate_days: autoDeactivateDaysOf(update.metadata ?? member.metadata),
    },
  });
  revalidatePath("/admin/sales");
  revalidatePath("/admin/sales/tree");
  revalidatePath("/admin/sales/referrals");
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
  if (mobileDigits(mobile).length < 7) return { error: "Enter the member's mobile number." };
  if (await isMobileTaken(mobile)) return { error: "An account with this mobile number already exists." };
  const place = memberLocation(formData);
  if ("error" in place) return { error: place.error };
  const pct = pctRaw === "" ? null : Number(pctRaw);
  if (pct !== null && !(pct >= 0 && pct <= 100)) return { error: "Commission must be 0–100%." };
  const target = targetRaw === "" ? null : fromAdmin(Number(targetRaw));
  if (target !== null && !(target >= 0)) return { error: "Target must be 0 or more." };
  const sponsor = await resolveSponsor(formData);
  if ("error" in sponsor) return { error: sponsor.error };
  const franchise = parseFranchiseForm(formData);
  if (franchise && "error" in franchise) return { error: franchise.error };
  // Optional: set a temporary password here instead of e-mailing an invite
  // (e.g. testing on localhost, or no e-mail access). They can change it
  // later from Profile & Payouts.
  const tempPassword = String(formData.get("temp_password") ?? "");
  if (tempPassword && tempPassword.length < 8) return { error: "The temporary password must be at least 8 characters." };
  const custom = await customCodeFrom(formData, null);
  if ("error" in custom) return { error: custom.error };
  const autoDays = Number(formData.get("auto_deactivate_days") ?? 0);
  if (!(AUTO_DEACTIVATE_CHOICES as readonly number[]).includes(autoDays)) return { error: "Choose after how many days, or Never." };

  const service = createAdminClient();
  const created = tempPassword
    ? await service.auth.admin.createUser({ email, password: tempPassword, email_confirm: true, user_metadata: { full_name: fullName, mobile } })
    : await inviteByEmail(email, { full_name: fullName, mobile }, { name: fullName, as: "a member of the Sales Team", by: "BrandGills" });
  if (created.error || !created.data.user) {
    const msg = created.error?.message ?? "Couldn't create the account.";
    return { error: /already been registered|already exists/i.test(msg) ? "An account with this e-mail already exists." : msg };
  }
  const userId = created.data.user.id;
  const inviteMailError = (created as { emailError?: string }).emailError;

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
        mobile,
        country: place.country,
        metadata: { state: place.state, city: place.city, location: place.text, ...(autoDays ? { auto_deactivate_days: autoDays } : {}) },
        referral_code: custom.code && i === 0 ? custom.code : newCode(fullName, i),
        sales_commission_pct: pct,
        referred_by: sponsor.id,
      })
      .eq("id", userId);
    setupError = error ? error.message : null;
    if (!error || error.code !== "23505") break;
  }
  if (setupError) return { error: `Invite sent, but setting up the account failed: ${setupError}` };

  const targetError = await saveTarget(service, userId, { target, formData });
  if (targetError) return { error: `Member added, but the target wasn't saved: ${targetError.error}` };
  if (franchise?.kind) {
    const franchiseError = await applyFranchiseRole(admin.id, userId, franchise);
    if (franchiseError) return { error: `Member added, but the franchise role wasn't saved: ${franchiseError}` };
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
  revalidatePath("/admin/sales/tree");
  revalidatePath("/admin/sales/referrals");
  revalidatePath("/admin/users");
  redirect(tempPassword ? "/admin/sales?added=2" : inviteMailError ? "/admin/sales?added=3" : "/admin/sales?added=1");
}

export async function resendSalesInvite(userId: string, _prev: AdminActionState, _formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const service = createAdminClient();
  const { data } = await service.auth.admin.getUserById(userId);
  const user = data.user;
  if (!user?.email) return { error: "User not found." };
  if (user.email_confirmed_at) return { error: "They've already accepted the invite — they can use Forgot password if needed." };

  const memberName = String(user.user_metadata?.full_name ?? "");
  const { error } = await resendInvite(user.email, { name: memberName, as: "a member of the Sales Team" });
  if (error) return { error };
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
  revalidatePath("/admin/sales/tree");
  revalidatePath("/admin/sales/referrals");
  const teamNote = result.overrides.length ? ` + ${result.overrides.length} Team Sales commission${result.overrides.length === 1 ? "" : "s"}` : "";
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
  const { data: saleRow } = await supabase.from("referral_sales").select("*").eq("id", saleId).single();
  if (!saleRow) return { error: "Sale not found." };
  const sale = saleRow as { id: string; sales_id: string; status: string; item_label: string; commission_amount: number; level: number; payout_request_id?: string | null };
  if (sale.payout_request_id && sale.status === "approved") {
    return { error: "This commission is part of the member's payout request — pay or decline it from Payout Requests." };
  }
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
  revalidatePath("/admin/sales/tree");
  revalidatePath("/admin/sales/referrals");
  return { success: `${rule.title}.${voided ? ` ${voided} Team Sales / franchise commission${voided === 1 ? "" : "s"} also ${status}.` : ""}` };
}

// -----------------------------------------------------------------------
// Expire an approved on-site client (e.g. they never bought the plan). The
// client shows as Expired in the sales member's My Clients, recurring months
// stop, and every commission on it that isn't paid yet (the sale, its
// recurring months, and the team / franchise commissions they made) is
// cancelled. Paid commission stays. Needs migration 0097.
// -----------------------------------------------------------------------
export async function expireOnsiteClient(saleId: string, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 200);
  const db = createAdminClient();

  const { data: row } = await db.from("referral_sales").select("*").eq("id", saleId).maybeSingle();
  if (!row) return { error: "Sale not found." };
  // A recurring month belongs to the first sale: expire that one.
  const parentId: string = row.recurring_parent_id ?? row.id;
  const { data: parent } = parentId === row.id ? { data: row } : await db.from("referral_sales").select("*").eq("id", parentId).maybeSingle();
  if (!parent) return { error: "Sale not found." };
  if (parent.source !== "onsite" || Number(parent.level) !== 0) return { error: "Only an on-site client can be expired." };
  if (!("expired_at" in parent)) return { error: "Expiring clients needs migration 0097_onsite_client_expiry.sql. Run it in Supabase, then try again." };
  if (parent.expired_at) return { error: "This client is already expired." };
  if (!["approved", "paid"].includes(parent.status)) return { error: "Only an approved client can be expired. A sale still in review can be rejected instead." };

  const now = new Date().toISOString();
  const { error } = await db.from("referral_sales").update({ expired_at: now, recurring: false }).eq("id", parentId);
  if (error) return { error: error.message };

  // Every row of this client: the sale, its recurring months, and the commissions they made up the team.
  const { data: months } = await db.from("referral_sales").select("id").eq("recurring_parent_id", parentId);
  const saleIds = [parentId, ...((months ?? []) as { id: string }[]).map((m) => m.id)];
  const why = `Client expired${reason ? `: ${reason}` : ""}`;
  const cancel = async (column: "id" | "source_sale_id") =>
    (await db.from("referral_sales").update({ status: "cancelled", note: why }).in(column, saleIds).in("status", ["pending", "approved"]).is("payout_request_id", null).select("id")).data?.length ?? 0;
  const stopped = (await cancel("id")) + (await cancel("source_sale_id"));
  // Commission already in a payout request is left for Payout Requests to settle.
  const { count: inPayout } = await db.from("referral_sales").select("id", { count: "exact", head: true }).in("id", saleIds).eq("status", "approved").not("payout_request_id", "is", null);

  await logAdminAction(admin.id, "sales.onsite_client_expired", {
    targetUserId: parent.sales_id,
    entityType: "referral_sale",
    entityId: parentId,
    notes: reason || null,
    metadata: { client: parent.customer_name, commissions_stopped: stopped },
  });
  await notifyUser(parent.sales_id, {
    category: "payment",
    title: "On-site client expired",
    sub: `${parent.customer_name ?? "Your client"} (${String(parent.item_label).replace(/ \(recurring month \d+\)$/, "")}) is expired. Its commission has stopped.${reason ? ` Reason: ${reason}` : ""}`,
    link: "/sales/customers",
  });
  revalidatePath("/admin/sales");
  revalidatePath("/admin/sales/tree");
  revalidatePath("/admin/sales/referrals");
  revalidatePath("/sales", "layout");
  return {
    success: `${parent.customer_name ?? "Client"} expired. ${stopped} unpaid commission${stopped === 1 ? "" : "s"} stopped.${inPayout ? ` ${inPayout} already in a payout request: settle ${inPayout === 1 ? "it" : "them"} in Payout Requests.` : ""}`,
  };
}

// -----------------------------------------------------------------------
// Active / inactive switch on the Team Members table. Inactive members
// can't sign in and don't earn team overrides (their level still counts,
// so everyone above keeps their normal depth — see sales-commission.ts).
// -----------------------------------------------------------------------
export async function setSalesMemberActive(userId: string, active: boolean): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const service = createAdminClient();
  const { data: member } = await service.from("profiles").select("id, account_type, status, metadata").eq("id", userId).maybeSingle();
  if (!member || member.account_type !== "sales") return { error: "Sales member not found." };
  const status = active ? "active" : "deactivated";
  if (member.status === status) return { success: "No change." };
  // Activating starts their "days without a sale" again from today.
  const meta = { ...((member.metadata as Record<string, unknown> | null) ?? {}) };
  if (active) {
    meta.active_since = new Date().toISOString();
    delete meta.auto_deactivated_at;
  }
  const { error } = await service
    .from("profiles")
    .update({ status, status_reason: active ? null : "Deactivated from the Sales Team page", ...(active ? { metadata: meta } : {}) })
    .eq("id", userId);
  if (error) return { error: error.message };
  await logAdminAction(admin.id, active ? "sales.member_activate" : "sales.member_deactivate", {
    targetUserId: userId,
    entityType: "sales_member",
    entityId: userId,
    metadata: { before: member.status, after: status },
  });
  revalidatePath("/admin/sales");
  revalidatePath("/admin/sales/tree");
  revalidatePath("/admin/sales/referrals");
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
  revalidatePath("/admin/sales/tree");
  revalidatePath("/admin/sales/referrals");
  return { success: "Password set — they can sign in now and change it from Profile & Payouts." };
}
