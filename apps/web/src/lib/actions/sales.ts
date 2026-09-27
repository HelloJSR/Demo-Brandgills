"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { recordSaleWithOverrides } from "@/lib/sales-commission";
import { localToInr } from "@/lib/currency";
import { isValidIban, isValidSwift } from "@/lib/iban";

export type SalesActionState = { error?: string; success?: string } | undefined;

// -----------------------------------------------------------------------
// Report a sale made on the On-Site Service website (brandgills.com).
// It enters the ledger as "pending" — an admin verifies it before the
// commission (and any team overrides) can be approved and paid.
// -----------------------------------------------------------------------
export async function reportOnsiteSale(_prev: SalesActionState, formData: FormData): Promise<SalesActionState> {
  const me = await requireRole("sales");
  const service = String(formData.get("service") ?? "").trim().slice(0, 120);
  const customer = String(formData.get("customer_name") ?? "").trim().slice(0, 120);
  const reference = String(formData.get("reference") ?? "").trim().slice(0, 120);
  const kind = String(formData.get("item_type") ?? "onsite_service");
  const amountLocal = Number(String(formData.get("amount") ?? "").trim());
  if (!service) return { error: "Enter the service or package sold." };
  if (!customer) return { error: "Enter the customer's name or business." };
  if (!(amountLocal > 0)) return { error: "Enter the sale amount." };
  if (!reference) return { error: "Add the order / invoice reference so the admin can verify it." };

  const result = await recordSaleWithOverrides({
    salesId: me.id,
    customerName: customer,
    source: "onsite",
    itemType: kind === "other" ? "other" : "onsite_service",
    itemLabel: service,
    saleAmount: Math.round(localToInr(amountLocal, me.country) * 100) / 100,
    createdBy: me.id,
    note: `Reported by member · ref ${reference}`,
  });
  if (result.error) return { error: result.error };
  revalidatePath("/sales", "layout");
  revalidatePath("/admin/sales");
  return { success: "Sale reported — it shows as pending until an admin verifies it." };
}

// -----------------------------------------------------------------------
// Ask the admin to add someone to your team. Sales accounts are only ever
// created by an admin (§4.22); approving this invites them with you as
// their sponsor, so their sales earn you team overrides.
// -----------------------------------------------------------------------
export async function requestTeamMember(_prev: SalesActionState, formData: FormData): Promise<SalesActionState> {
  const me = await requireRole("sales");
  const fullName = String(formData.get("full_name") ?? "").trim().slice(0, 120);
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const mobile = String(formData.get("mobile") ?? "").trim().slice(0, 30);
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  if (!fullName) return { error: "Enter their full name." };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter a valid e-mail address." };

  const supabase = await createClient();
  const { data: existing } = await supabase.from("sales_member_requests").select("id").eq("sponsor_id", me.id).eq("email", email).eq("status", "pending").maybeSingle();
  if (existing) return { error: "You've already requested this person — the admin will review it." };
  const { error } = await supabase.from("sales_member_requests").insert({ sponsor_id: me.id, full_name: fullName, email, mobile: mobile || null, note: note || null });
  if (error) return { error: /sales_member_requests/.test(error.message) ? "Team requests need migration 0049." : error.message };
  revalidatePath("/sales/team");
  revalidatePath("/admin/sales");
  return { success: `Request sent. Once an admin approves it, ${fullName} gets an invite and joins your team.` };
}

// -----------------------------------------------------------------------
// Where approved commissions are paid (the admin records each payout).
// -----------------------------------------------------------------------
export async function saveSalesPayout(_prev: SalesActionState, formData: FormData): Promise<SalesActionState> {
  const me = await requireRole("sales");
  const method = String(formData.get("payout_method") ?? "");
  const update: Record<string, string | null> = {
    payout_method: null,
    payout_upi_id: null,
    payout_bank_account: null,
    payout_bank_ifsc: null,
    payout_bank_holder_name: null,
    payout_iban: null,
    payout_swift: null,
    payout_bank_name: null,
  };
  const text = (k: string) => String(formData.get(k) ?? "").trim();
  if (method === "upi") {
    const upi = text("payout_upi_id");
    if (!/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(upi)) return { error: "Enter a valid UPI ID (name@bank)." };
    Object.assign(update, { payout_method: "upi", payout_upi_id: upi });
  } else if (method === "bank") {
    const account = text("payout_bank_account");
    const ifsc = text("payout_bank_ifsc").toUpperCase();
    const holder = text("payout_bank_holder_name");
    if (!/^\d{6,20}$/.test(account)) return { error: "Enter a valid account number." };
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return { error: "Enter a valid IFSC code." };
    if (!holder) return { error: "Enter the account holder's name." };
    Object.assign(update, { payout_method: "bank", payout_bank_account: account, payout_bank_ifsc: ifsc, payout_bank_holder_name: holder });
  } else if (method === "iban") {
    const iban = text("payout_iban").replace(/\s+/g, "").toUpperCase();
    const swift = text("payout_swift").toUpperCase();
    const holder = text("payout_bank_holder_name");
    if (!isValidIban(iban)) return { error: "That IBAN doesn't look right — check it again." };
    if (swift && !isValidSwift(swift)) return { error: "Enter a valid SWIFT / BIC code." };
    if (!holder) return { error: "Enter the account holder's name." };
    Object.assign(update, { payout_method: "iban", payout_iban: iban, payout_swift: swift || null, payout_bank_name: text("payout_bank_name") || null, payout_bank_holder_name: holder });
  } else {
    return { error: "Choose how you want to be paid." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update(update).eq("id", me.id);
  if (error) return { error: error.message };
  revalidatePath("/sales/profile");
  return { success: "Payout details saved." };
}
