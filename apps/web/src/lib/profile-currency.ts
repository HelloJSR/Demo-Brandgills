import { createAdminClient } from "@/lib/supabase/admin";
import { fmtCurrencyLocalized } from "@/lib/currency";

/** Formats a stored (INR) amount in a given user's own currency — for
 *  notification text that's written once and read by that user, who may be
 *  in a different country from whoever triggered it. Server-only. */
export async function fmtForProfile(profileId: string, amountInInr: number): Promise<string> {
  const { data } = await createAdminClient().from("profiles").select("country").eq("id", profileId).maybeSingle();
  return fmtCurrencyLocalized(amountInInr, data?.country ?? null);
}
