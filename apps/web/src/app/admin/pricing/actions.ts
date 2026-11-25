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
  // Entered in the admin currency (AED); stored in INR.
  const price = fromAdmin(Number(formData.get("price")));
  const tag = String(formData.get("tag") ?? "");
  const sortOrder = Math.round(Number(formData.get("sort_order") ?? 0)) || 0;
  const active = formData.get("active") === "on";
  const audience = String(formData.get("audience") ?? "all");

  if (!label) return { error: "Give the package a name." };
  if (!(credits > 0)) return { error: "Credits must be at least 1." };
  if (!(price >= 0)) return { error: "Enter a valid price." };
  if (!["creator", "brand", "agency", "all"].includes(audience)) return { error: "Choose who the package is for." };

  const row = { label, credits, price_inr: price, tag: TAGS.includes(tag) ? tag : null, sort_order: sortOrder, active, audience };
  const missingColumn = (e: { message: string }) => /audience/i.test(e.message) && /column|schema cache/i.test(e.message);
  const supabase = await createClient();

  if (packageId) {
    const { error } = await supabase.from("credit_packages").update(row).eq("id", packageId);
    if (error) return { error: missingColumn(error) ? "Run migration 0072_credit_package_audience.sql in Supabase first, then save again." : error.message };
  } else {
    const id =
      label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 40) || "pack";
    const { error } = await supabase.from("credit_packages").insert({ id: `${id}-${Date.now().toString(36)}`, ...row });
    if (error) return { error: missingColumn(error) ? "Run migration 0072_credit_package_audience.sql in Supabase first, then save again." : error.message };
  }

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
