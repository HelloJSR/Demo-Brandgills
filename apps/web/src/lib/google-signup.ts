import "server-only";
import { createHmac, timingSafeEqual } from "crypto";

// Someone new pressed "Continue with Google". Nothing is created yet: the Google
// e-mail, name and photo are kept in a signed, httpOnly cookie for 30 minutes
// while they fill in /complete-account, and the account is made only when that
// form is sent. Walking away leaves nothing behind.

export const GOOGLE_SIGNUP_COOKIE = "bg_google_signup";
export const GOOGLE_SIGNUP_MAX_AGE = 30 * 60;

export type GoogleSignup = { email: string; name: string; picture: string | null; exp: number };

function sign(payload: string): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  return createHmac("sha256", `google-signup:${secret}`).update(payload).digest("base64url");
}

/** The cookie value for a Google account that has no BrandGills account yet. */
export function sealGoogleSignup(d: { email: string; name: string; picture: string | null }): string {
  const payload = Buffer.from(JSON.stringify({ ...d, exp: Date.now() + GOOGLE_SIGNUP_MAX_AGE * 1000 })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

/** Reads the cookie back; null when it's missing, altered or older than 30 minutes. */
export function openGoogleSignup(value: string | undefined | null): GoogleSignup | null {
  if (!value) return null;
  const [payload, sig] = value.split(".");
  if (!payload || !sig) return null;
  const want = Buffer.from(sign(payload));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<GoogleSignup>;
    if (typeof d.email !== "string" || !d.email.includes("@") || typeof d.exp !== "number" || d.exp < Date.now()) return null;
    return { email: d.email.toLowerCase(), name: typeof d.name === "string" ? d.name : "", picture: typeof d.picture === "string" ? d.picture : null, exp: d.exp };
  } catch {
    return null;
  }
}
