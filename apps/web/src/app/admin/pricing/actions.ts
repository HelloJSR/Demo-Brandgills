"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { fromAdmin } from "@/lib/format";

const TAGS = ["popular", "best_value", "max_savings"];

function revalidateWallets() {
  revalidatePath("/admin/pricing");
  revalidatePath("/brand/wallet");
  revalidatePath("/creator/wallet");
  revalidatePath("/agency/wallet");
}

// Create (packageId = null) or update a credit package (§4.10 "Administrators
// can create, modify, activate, or deactivate credit packages").
export async function saveCreditPackage(packageId: string | null, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const label = String(formData.get("label") ?? "").trim();
  const credits = Math.round(Number(formData.get("credits")));
  // Entered in the admin currency (AED); stored in INR. "price" is the actual
  // (regular) price; with a discount, members pay the discount price and see the
  // actual price struck through (migration 0110).
  const listPrice = fromAdmin(Number(formData.get("price")));
  const discountType = String(formData.get("discount_type") ?? "none");
  const discountRaw = String(formData.get("discount_value") ?? "").trim();
  let price = listPrice;
  let discount: { list_price_inr: number; discount_type: "price" | "pct" } | null = null;
  if ((discountType === "price" || discountType === "pct") && discountRaw !== "") {
    const v = Number(discountRaw);
    if (discountType === "pct") {
      if (!(v > 0 && v < 100)) return { error: "The discount has to be between 0% and 100%." };
      price = Math.round(listPrice * (1 - v / 100) * 100) / 100;
    } else {
      if (!(v >= 0) || fromAdmin(v) >= listPrice) return { error: "The discount price has to be lower than the actual price." };
      price = fromAdmin(v);
    }
    discount = { list_price_inr: Math.round(listPrice * 100) / 100, discount_type: discountType };
  }
  const tag = String(formData.get("tag") ?? "");
  const sortOrder = Math.round(Number(formData.get("sort_order") ?? 0)) || 0;
  const active = formData.get("active") === "on";
  const audience = String(formData.get("audience") ?? "all");

  if (!label) return { error: "Give the package a name." };
  if (!(credits > 0)) return { error: "Credits must be at least 1." };
  if (!(price >= 0)) return { error: "Enter a valid price." };
  if (!["creator", "brand", "agency", "all"].includes(audience)) return { error: "Choose who the package is for." };

  const base = { label, credits, price_inr: price, tag: TAGS.includes(tag) ? tag : null, sort_order: sortOrder, active, audience };
  const row = { ...base, list_price_inr: discount?.list_price_inr ?? null, discount_type: discount?.discount_type ?? null };
  const missingColumn = (e: { message: string }, col: RegExp) => col.test(e.message) && /column|schema cache/i.test(e.message);
  const noDiscountColumns = (e: { message: string }) => missingColumn(e, /list_price_inr|discount_type/i);
  const explain = (e: { message: string }) =>
    noDiscountColumns(e)
      ? "Discounts on credit packages need migration 0110_credit_package_discount.sql in Supabase first."
      : missingColumn(e, /audience/i)
        ? "Run migration 0072_credit_package_audience.sql in Supabase first, then save again."
        : e.message;
  const supabase = await createClient();
  const id = packageId ?? `${
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "pack"
  }-${Date.now().toString(36)}`;
  const write = (r: Record<string, unknown>) => (packageId ? supabase.from("credit_packages").update(r).eq("id", packageId) : supabase.from("credit_packages").insert({ id, ...r }));
  let { error } = await write(row);
  // Before migration 0110 a package without a discount still saves.
  if (error && noDiscountColumns(error) && !discount) ({ error } = await write(base));
  if (error) return { error: explain(error) };

  await logAdminAction(admin.id, packageId ? "credit_package.update" : "credit_package.create", { entityType: "credit_package", entityId: packageId ?? label, metadata: row });
  revalidateWallets();
  return { success: packageId ? "Package updated." : "Package created." };
}

/** Shows or hides a package on Wallet → Buy Credits (the switch on its card). */
export async function setPackageActive(packageId: string, active: boolean): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const { error } = await supabase.from("credit_packages").update({ active }).eq("id", String(packageId));
  if (error) return { error: error.message };
  await logAdminAction(admin.id, active ? "credit_package.show" : "credit_package.hide", { entityType: "credit_package", entityId: String(packageId) });
  revalidateWallets();
  return { success: active ? "Package is visible to users." : "Package is hidden." };
}

/** Saves the order of the packages after they are dragged (first id = shown first). */
export async function reorderPackages(ids: string[]): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const list = (Array.isArray(ids) ? ids : []).map(String).slice(0, 100);
  if (!list.length) return { error: "Nothing to reorder." };
  const supabase = await createClient();
  for (let i = 0; i < list.length; i++) {
    const { error } = await supabase.from("credit_packages").update({ sort_order: (i + 1) * 10 }).eq("id", list[i]);
    if (error) return { error: error.message };
  }
  await logAdminAction(admin.id, "credit_package.reorder", { entityType: "credit_package", metadata: { order: list } });
  revalidateWallets();
  return { success: "Order updated." };
}

/** Deletes a credit package for good (past purchases keep their own record). */
export async function deletePackage(packageId: string): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const { data: gone, error } = await supabase.from("credit_packages").delete().eq("id", String(packageId)).select("id, label");
  if (error) return { error: error.message };
  if (!gone?.length) return { error: "Package not found." };
  await logAdminAction(admin.id, "credit_package.delete", { entityType: "credit_package", entityId: String(packageId), metadata: { label: gone[0].label } });
  revalidateWallets();
  return { success: "Package deleted." };
}
