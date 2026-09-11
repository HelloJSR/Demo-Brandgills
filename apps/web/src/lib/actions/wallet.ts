"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { CREDIT_PACKAGES } from "@brandgills/shared";

export type ActionState = { error?: string; success?: string } | undefined;

// -----------------------------------------------------------------------
// No payment gateway is connected yet (no Razorpay/Stripe keys in this
// project), so this credits the account directly instead of pretending to
// charge a card. When a real gateway is wired up, insert the
// credit_transactions row from its payment-confirmed webhook instead of
// here — the package list, UI and DB trigger that applies the balance all
// stay the same.
// -----------------------------------------------------------------------
export async function buyCredits(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const packageId = String(formData.get("package_id") ?? "");
  const pkg = CREDIT_PACKAGES.find((p) => p.id === packageId);
  if (!pkg) return { error: "Select a credit package." };

  const { error } = await supabase.from("credit_transactions").insert({
    profile_id: profile.id,
    type: "credit_purchase",
    description: `Purchased ${pkg.credits} credits`,
    amount: pkg.credits,
    direction: "credit",
  });
  if (error) return { error: error.message };

  revalidatePath("/creator/wallet");
  revalidatePath("/brand/wallet");
  return { success: `${pkg.credits} credits added to your account.` };
}
