import { createAdminClient } from "@/lib/supabase/admin";

/** Digits only — "+971 50-123 4567" and "971501234567" compare equal. */
export function mobileDigits(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\D/g, "");
}

/**
 * Whether another account already uses this mobile number. Numbers are
 * stored as typed, so candidates are found by their last 9 digits and then
 * compared digit-for-digit (a local "050…" still matches "+97150…").
 */
export async function isMobileTaken(mobile: string, excludeProfileId?: string): Promise<boolean> {
  const digits = mobileDigits(mobile);
  if (digits.length < 7) return false;
  const tail = digits.slice(-9);
  try {
    const { data } = await createAdminClient().from("profiles").select("id, mobile").ilike("mobile", `%${tail.slice(-4)}%`).limit(200);
    return (data ?? []).some((p) => {
      if (p.id === excludeProfileId) return false;
      const other = mobileDigits(p.mobile);
      return other.length >= 7 && (other === digits || other.slice(-9) === tail);
    });
  } catch (err) {
    // A missing SUPABASE_SERVICE_ROLE_KEY (or a network blip) must not take
    // signup down with it; the duplicate check is skipped and logged instead.
    console.error("isMobileTaken failed, skipping duplicate-mobile check:", err);
    return false;
  }
}
