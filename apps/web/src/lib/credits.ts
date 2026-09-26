import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export interface CreditExpiryInfo {
  /** Credits written off just now. */
  expired: number;
  /** The next batch about to expire (0 = nothing scheduled). */
  nextAmount: number;
  nextExpiresAt: string | null;
}

/**
 * Writes off this account's expired, unspent credits (migration 0044) and
 * reports the next batch due to expire. Never throws — without the
 * migration it simply reports nothing.
 */
export async function expireCredits(profileId: string): Promise<CreditExpiryInfo> {
  const { data, error } = await createAdminClient().rpc("expire_credits", { p_profile: profileId });
  if (error || !data) return { expired: 0, nextAmount: 0, nextExpiresAt: null };
  const d = data as { expired?: number; next_amount?: number; next_expires_at?: string | null };
  return { expired: Number(d.expired) || 0, nextAmount: Number(d.next_amount) || 0, nextExpiresAt: d.next_expires_at ?? null };
}
