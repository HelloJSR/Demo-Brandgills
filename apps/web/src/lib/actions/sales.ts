"use server";

import { revalidatePath } from "next/cache";
import { notifyAdmins } from "@/lib/notify";
import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { recordSaleWithOverrides } from "@/lib/sales-commission";
import { localToInr } from "@/lib/currency";
import { isValidIban, isValidSwift } from "@/lib/iban";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings, salesPayoutFeeFor } from "@/lib/platform-settings";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { setupPending } from "@/lib/setup-pending";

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
  const details = String(formData.get("service_details") ?? "").trim().slice(0, 200);
  const contactName = String(formData.get("contact_name") ?? "").trim().slice(0, 120);
  const contactPhone = String(formData.get("contact_phone") ?? "").trim().slice(0, 30);
  const contactEmail = String(formData.get("contact_email") ?? "").trim().toLowerCase().slice(0, 160);
  const amountLocal = Number(String(formData.get("amount") ?? "").trim());
  const recurring = String(formData.get("sale_type") ?? "") === "recurring";
  if (!["one_time", "recurring"].includes(String(formData.get("sale_type") ?? ""))) return { error: "Choose one-time or recurring monthly." };
  if (!service) return { error: "Enter the service or package sold." };
  if (!customer) return { error: "Enter the business name." };
  if (!(amountLocal > 0)) return { error: "Enter the sale amount." };
  if (!contactName) return { error: "Enter the name of the contact person." };
  if (!/^\+?[\d\s()-]{7,}$/.test(contactPhone)) return { error: "Enter a valid contact number." };
  if (contactEmail && !/^\S+@\S+\.\S+$/.test(contactEmail)) return { error: "Enter a valid e-mail address, or leave it empty." };
  if (!reference) return { error: "Add the order / invoice reference so the admin can verify it." };

  const result = await recordSaleWithOverrides({
    salesId: me.id,
    customerName: customer,
    source: "onsite",
    itemType: "onsite_service",
    itemLabel: service,
    saleAmount: Math.round(localToInr(amountLocal, me.country) * 100) / 100,
    createdBy: me.id,
    note: `${recurring ? "Recurring monthly · " : ""}Reported by member · ref ${reference}${details ? ` · ${details}` : ""} · Contact: ${[contactName, contactPhone, contactEmail].filter(Boolean).join(", ")}`,
  });
  if (result.error) return { error: result.error };
  // Recurring: each month after this one earns the recurring commission (lib/sales-recurring.ts).
  if (recurring && result.saleId) {
    const { error: recurringError } = await createAdminClient().from("referral_sales").update({ recurring: true }).eq("id", result.saleId);
    if (recurringError) {
      setupPending("Recurring months need migration 0083 in Supabase.");
      return { success: "Sale reported as pending." };
    }
  }
  // The admin checks the order against its invoice before the commission counts.
  await notifyAdmins({
    category: "payment",
    title: "On-site sale to review",
    sub: `${me.full_name || "A sales member"} reported ${service} for ${customer} (${fmtCurrencyLocalized(localToInr(amountLocal, me.country), me.country)}) · ref ${reference}`,
    link: "/admin/sales/referrals?src=onsite&status=pending",
  });
  revalidatePath("/sales", "layout");
  revalidatePath("/admin/sales");
  revalidatePath("/admin/sales/tree");
  revalidatePath("/admin/sales/referrals");
  return {
    success: recurring
      ? "Recurring sale reported. It shows as pending until an admin verifies it; after that each month adds a pending recurring commission."
      : "Sale reported — it shows as pending until an admin verifies it.",
  };
}

// -----------------------------------------------------------------------
// Where approved commissions are paid (the admin records each payout).
// -----------------------------------------------------------------------
export async function saveSalesPayout(_prev: SalesActionState, formData: FormData): Promise<SalesActionState> {
  const me = await requireRole("sales");
  const method = String(formData.get("payout_method") ?? "");
  const update: Record<string, string | null> = {
    payout_method: null,
    // Clears a UPI ID saved before UPI was removed.
    payout_upi_id: null,
    payout_bank_account: null,
    payout_bank_ifsc: null,
    payout_bank_holder_name: null,
    payout_iban: null,
    payout_swift: null,
    payout_bank_name: null,
  };
  const text = (k: string) => String(formData.get(k) ?? "").trim();
  if (method === "bank") {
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
    return { error: "Add your bank details." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update(update).eq("id", me.id);
  if (error) return { error: error.message };
  revalidatePath("/sales/profile");
  revalidatePath("/sales/payouts");
  return { success: "Payout details saved." };
}

// -----------------------------------------------------------------------
// Ask to be paid every approved commission that isn't already in a request.
// The admin pays it to the member's bank account and marks it paid with the bank reference.
// -----------------------------------------------------------------------
export async function requestSalesPayout(_prev: SalesActionState, _formData: FormData): Promise<SalesActionState> {
  const me = await requireRole("sales");
  if (me.payout_method !== "bank" && me.payout_method !== "iban") return { error: "Add your bank details first (Payouts → Where you're paid), so we know where to pay you." };

  const admin = createAdminClient();
  const settings = await getPlatformSettings();

  const { data: open, error: openError } = await admin.from("sales_payout_requests").select("id").eq("sales_id", me.id).eq("status", "pending").limit(1);
  if (openError) return { error: /sales_payout_requests/.test(openError.message) ? setupPending("Payout requests need migration 0070 — ask the admin to run it.") : openError.message };
  if (open?.length) return { error: "You already have a payout request waiting for the admin. You can send another once it is paid." };

  const { data: approved, error } = await admin
    .from("referral_sales")
    .select("id, commission_amount")
    .eq("sales_id", me.id)
    .eq("status", "approved")
    .is("payout_request_id", null);
  if (error) return { error: error.message };
  const list = (approved ?? []) as { id: string; commission_amount: number }[];
  const amount = Math.round(list.reduce((s, r) => s + Number(r.commission_amount), 0) * 100) / 100;
  if (list.length === 0 || amount <= 0) return { error: "You have no approved commission to be paid yet." };
  const minimum = Number(settings.payouts.sales_min_payout_inr ?? 0);
  if (amount < minimum) return { error: `The minimum payout is ${fmtCurrencyLocalized(minimum, me.country)} — you have ${fmtCurrencyLocalized(amount, me.country)} approved.` };

  const fee = salesPayoutFeeFor(settings, amount);
  if (fee >= amount) return { error: "The payout fee is higher than your approved commission — wait until more is approved." };
  const net = Math.round((amount - fee) * 100) / 100;

  const details =
    me.payout_method === "iban"
        ? { holder_name: me.payout_bank_holder_name ?? "", iban: me.payout_iban ?? "", swift: me.payout_swift ?? "", bank_name: me.payout_bank_name ?? "" }
        : { holder_name: me.payout_bank_holder_name ?? "", account: me.payout_bank_account ?? "", ifsc: me.payout_bank_ifsc ?? "" };

  const { data: request, error: insertError } = await admin
    .from("sales_payout_requests")
    .insert({ sales_id: me.id, amount, platform_fee: fee, net_amount: net, payout_method: me.payout_method, payout_details: details })
    .select("id")
    .single();
  if (insertError || !request) return { error: insertError?.message ?? "Couldn't send the request." };

  // Only the commissions still free are taken, so two quick clicks can't claim the same ones twice.
  const { data: claimed, error: claimError } = await admin
    .from("referral_sales")
    .update({ payout_request_id: request.id })
    .in("id", list.map((r) => r.id))
    .eq("status", "approved")
    .is("payout_request_id", null)
    .select("id");
  if (claimError || (claimed ?? []).length !== list.length) {
    await admin.from("referral_sales").update({ payout_request_id: null }).eq("payout_request_id", request.id);
    await admin.from("sales_payout_requests").delete().eq("id", request.id);
    return { error: claimError?.message ?? "Your commissions changed while sending — please try again." };
  }

  revalidatePath("/sales", "layout");
  revalidatePath("/admin/withdrawals");
  await notifyAdmins({
    category: "payment",
    title: "New sales payout request",
    sub: `${me.business_name || me.full_name || me.username || "A user"} asked to be paid ${fmtCurrencyLocalized(net, "AE")} in commission.`,
    link: "/admin/withdrawals",
    emailSubject: `Sales payout request: ${me.business_name || me.full_name || me.username || "A user"}`,
    emailBody: `${me.business_name || me.full_name || me.username || "A user"} from the sales team asked to be paid their approved commission.`,
    details: [
      { label: "Approved commission", value: fmtCurrencyLocalized(amount, "AE") },
      { label: "Fee", value: fmtCurrencyLocalized(fee, "AE") },
      { label: "To send", value: fmtCurrencyLocalized(net, "AE") },
    ],
    ctaLabel: "Open payout requests",
  });
  return { success: `Payout requested — ${fmtCurrencyLocalized(net, me.country)} will be sent to you once the admin pays it.` };
}
