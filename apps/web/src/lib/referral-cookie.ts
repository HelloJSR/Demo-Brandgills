// The cookie that remembers a sales member's referral code from their link or QR
// (set by rememberReferralCode, read by the Register form). Plain module: used on both sides.
export const REFERRAL_COOKIE = "bg_ref";

/** The remembered code in the browser, or "". */
export function readReferralCookie(): string {
  if (typeof document === "undefined") return "";
  const hit = document.cookie.split("; ").find((c) => c.startsWith(`${REFERRAL_COOKIE}=`));
  return hit ? decodeURIComponent(hit.slice(REFERRAL_COOKIE.length + 1)).replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 16) : "";
}
