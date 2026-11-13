"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { fromAdmin } from "@/lib/format";
import { COUPON_AUDIENCES, normalizeCouponCode } from "@/lib/coupons";

// Membership coupons (Admin → Membership Coupons). Amounts are typed in the
// admin currency and stored in INR, like plan prices. A coupon that has been
// used is paused rather than deleted, so its history stays.

const UUID = /^[0-9a-f-]{36}$/i;

/** A date input ("2026-12-31") as the start / end of that day, or null when blank. */
function dayBound(raw: FormDataEntryValue | null, end: boolean): string | null | "invalid" {
  const v = String(raw ?? "").trim();
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return "invalid";
  const d = new Date(`${v}T${end ? "23:59:59" : "00:00:00"}Z`);
  return Number.isNaN(d.getTime()) ? "invalid" : d.toISOString();
}

export async function saveCoupon(couponId: string | null, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const code = normalizeCouponCode(formData.get("code"));
  const description = String(formData.get("description") ?? "").trim().slice(0, 140);
  const type = String(formData.get("discount_type") ?? "percent");
  const rawValue = Number(formData.get("discount_value"));
  const capRaw = String(formData.get("max_discount") ?? "").trim();
  const chosenAudiences = String(formData.get("coupon_audience") ?? "").split(",");
  const audiences = COUPON_AUDIENCES.filter((a) => chosenAudiences.includes(a));
  const planIds = formData.getAll("plan_ids").map(String).filter((id) => UUID.test(id));
  const maxRaw = String(formData.get("max_redemptions") ?? "").trim();
  const perUser = Math.round(Number(formData.get("per_user_limit") || 1));
  const startsAt = dayBound(formData.get("starts_on"), false);
  const expiresAt = dayBound(formData.get("expires_on"), true);
  const active = formData.get("active") === "on";
  const showAtCheckout = formData.get("show_at_checkout") === "on";

  if (code.length < 3) return { error: "The code needs at least 3 letters or numbers (A-Z, 0-9 only)." };
  if (!["percent", "flat"].includes(type)) return { error: "Choose the type of discount." };
  if (!(rawValue > 0)) return { error: "Enter how much the coupon takes off." };
  if (type === "percent" && rawValue > 100) return { error: "A percentage can't be more than 100." };
  if (capRaw && type === "percent" && !(Number(capRaw) > 0)) return { error: "The maximum discount must be more than 0 (or leave it blank)." };
  const capInr = type === "percent" && capRaw ? fromAdmin(Number(capRaw)) : null;
  if (!audiences.length) return { error: "Choose who the coupon is for." };
  const maxRedemptions = maxRaw ? Math.round(Number(maxRaw)) : null;
  if (maxRedemptions !== null && !(maxRedemptions > 0)) return { error: "The total uses limit must be 1 or more (or leave it blank for unlimited)." };
  if (!(perUser >= 1)) return { error: "Uses per person must be at least 1." };
  if (startsAt === "invalid" || expiresAt === "invalid") return { error: "Enter valid dates." };
  if (startsAt && expiresAt && startsAt > expiresAt) return { error: "The end date must be after the start date." };

  const row = {
    code,
    description: description || null,
    discount_type: type,
    discount_value: type === "percent" ? Math.round(rawValue * 100) / 100 : fromAdmin(rawValue),
    max_discount_inr: capInr,
    audiences,
    plan_ids: planIds,
    max_redemptions: maxRedemptions,
    per_user_limit: perUser,
    starts_at: startsAt,
    expires_at: expiresAt,
    active,
    show_at_checkout: showAtCheckout,
    updated_at: new Date().toISOString(),
  };
  const supabase = await createClient();
  const write = (r: Record<string, unknown>) =>
    couponId
      ? supabase.from("membership_coupons").update(r).eq("id", couponId).select("id").single()
      : supabase.from("membership_coupons").insert({ ...r, created_by: admin.id }).select("id").single();
  let result = await write(row);
  // Before migration 0085 the column isn't there: save everything else and say so.
  let needsMigration = false;
  if (result.error && /show_at_checkout/.test(result.error.message)) {
    const { show_at_checkout: _skip, ...rest } = row;
    void _skip;
    result = await write(rest);
    needsMigration = true;
  }
  if (result.error) return { error: /duplicate|unique/i.test(result.error.message) ? "That code already exists. Choose another." : result.error.message };

  await logAdminAction(admin.id, couponId ? "membership_coupon.update" : "membership_coupon.create", { entityType: "membership_coupon", entityId: result.data.id, metadata: row });
  revalidatePath("/admin/coupons");
  if (needsMigration) return { success: `${couponId ? "Coupon updated" : "Coupon created"}. To show coupons at checkout, run migration 0085_coupon_checkout_offers.sql in Supabase first.` };
  return { success: couponId ? "Coupon updated." : "Coupon created." };
}

export async function setCouponActive(couponId: string, active: boolean): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  if (!UUID.test(couponId)) return { error: "Coupon not found." };
  const supabase = await createClient();
  const { error } = await supabase.from("membership_coupons").update({ active, updated_at: new Date().toISOString() }).eq("id", couponId);
  if (error) return { error: error.message };
  await logAdminAction(admin.id, active ? "membership_coupon.activate" : "membership_coupon.pause", { entityType: "membership_coupon", entityId: couponId });
  revalidatePath("/admin/coupons");
  return { success: active ? "Coupon is live again." : "Coupon paused." };
}

export async function deleteCoupon(couponId: string): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  if (!UUID.test(couponId)) return { error: "Coupon not found." };
  const supabase = await createClient();
  const { count } = await supabase.from("membership_coupon_redemptions").select("id", { count: "exact", head: true }).eq("coupon_id", couponId);
  if ((count ?? 0) > 0) return { error: "This coupon has been used, so it can't be deleted. Pause it instead." };
  const { error } = await supabase.from("membership_coupons").delete().eq("id", couponId);
  if (error) return { error: error.message };
  await logAdminAction(admin.id, "membership_coupon.delete", { entityType: "membership_coupon", entityId: couponId });
  revalidatePath("/admin/coupons");
  return { success: "Coupon deleted." };
}
