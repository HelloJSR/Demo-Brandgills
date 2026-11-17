import "server-only";
import { randomBytes, randomInt } from "node:crypto";
import { headers } from "next/headers";
import { sendEmail } from "@/lib/email";

// Sales agents added by their sponsor from Sales → My Team. The agent gets
// a login e-mail with a one-time password; on first sign-in they must set
// their own password (lib/first-login.ts + middleware).

export const ENGAGEMENTS = { full_time: "Full-time", part_time: "Part-time", freelance: "Freelance" } as const;
export type Engagement = keyof typeof ENGAGEMENTS;

/** Letters and digits that can't be mistaken for each other (no 0/O, 1/I/L, 5/S). */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRTUVWXYZ2346789";

/**
 * A sales member's referral code: their profile username or else first name (up to 6 letters; callers
 * pass the username first when there is one), a dash and 4 letters / numbers,
 * e.g. "MEGHA-D9U8". Random every time, so a retry after a clash simply makes another one (`attempt`
 * is kept for callers). The dash is only for reading: "megha d9u8" or "MEGHAD9U8" find the same member.
 */
export function newReferralCode(name?: string | null, attempt = 0): string {
  void attempt;
  const first = (name ?? "")
    .trim()
    .split(/\s+/)[0]
    .normalize("NFKD")
    .replace(/[^A-Za-z]/g, "")
    .toUpperCase()
    .slice(0, 6);
  const base = first.length >= 2 ? first : "MEMBER";
  const tail = Array.from(randomBytes(4), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
  return `${base}-${tail}`;
}

/**
 * A code the admin types for a member: letters and numbers only, 4 to 16 of them, upper case
 * ("Megha 2026" → "MEGHA2026"). Returns an error message instead when it can't be used.
 */
export function customReferralCode(raw: unknown): { code: string } | { error: string } {
  const code = String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length < 4 || code.length > 16) return { error: "A custom referral code needs 4 to 16 letters or numbers." };
  return { code };
}

/** A one-time password: capitals, digits, lowercase and a symbol, no look-alike characters. */
export function oneTimePassword(): string {
  const pick = (alphabet: string, n: number) => Array.from({ length: n }, () => alphabet[randomInt(alphabet.length)]);
  // 12 characters, so it also passes a stricter password policy in Supabase Auth.
  const chars = [...pick("ABCDEFGHJKMNPQRSTUVWXYZ", 4), ...pick("23456789", 3), ...pick("abcdefghjkmnpqrstuvwxyz", 4), ...pick("#@$%", 1)];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

/** Public base URL for links in e-mails. */
export async function appOrigin(): Promise<string> {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host") ?? "brandgills.com"}`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

/**
 * E-mails the agent their login. Returns whether it went out — the caller
 * shows the one-time password to the sponsor only when it didn't.
 */
export async function emailAgentLogin(opts: { to: string; name: string; otp: string; addedBy: string; resent?: boolean }): Promise<{ sent: boolean; error?: string }> {
  const first = opts.name.split(" ")[0] || opts.name;
  const loginUrl = `${await appOrigin()}/login`;
  const subject = opts.resent ? "Your new BrandGills sales team login" : "Welcome to the BrandGills sales team — your login";
  const intro = opts.resent
    ? `${opts.addedBy} sent you a new one-time password for your BrandGills sales account.`
    : `${opts.addedBy} has added you to their BrandGills sales team.`;

  const text = [
    `Hi ${first},`,
    "",
    intro,
    "",
    `Sign in: ${loginUrl}`,
    `E-mail: ${opts.to}`,
    `One-time password: ${opts.otp}`,
    "",
    "You'll choose your own password as soon as you sign in — the one-time password then stops working.",
    "BrandGills will never ask you for your password.",
  ].join("\n");

  const cell = (label: string, value: string, mono = false) =>
    `<td style="padding:10px 12px;border-radius:10px;background:#fbf4e2;border:1px solid #ecdcb2;vertical-align:top"><div style="font-size:11px;color:#8c8471">${label}</div><div style="font-size:${mono ? 16 : 13}px;font-weight:700;color:${mono ? "#8a6420" : "#211d15"};${mono ? "font-family:Consolas,Menlo,monospace;letter-spacing:.06em;" : ""}word-break:break-all">${esc(value)}</div></td>`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f2ee;font-family:Arial,Helvetica,sans-serif;color:#211d15">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e4e4e7;border-radius:14px">
<tr><td style="padding:24px 26px;font-size:14px;line-height:1.55">
<div style="font-size:20px;font-weight:800;margin-bottom:14px">BrandGills<span style="color:#d9a856">.</span></div>
<p style="margin:0 0 10px">Hi ${esc(first)},</p>
<p style="margin:0 0 14px">${esc(intro)} Use the details below to sign in — you'll set your own password straight away.</p>
<table role="presentation" width="100%" cellspacing="6" cellpadding="0" style="margin:0 -6px 14px"><tr>${cell("E-mail", opts.to)}${cell("One-time password", opts.otp, true)}</tr></table>
<a href="${esc(loginUrl)}" style="display:inline-block;padding:11px 20px;border-radius:8px;background:#c99a45;color:#fff;font-weight:700;text-decoration:none">Sign in to BrandGills</a>
<p style="margin:16px 0 0;font-size:12px;color:#8c8471">The one-time password stops working once you choose your own. BrandGills will never ask you for your password.</p>
</td></tr></table></body></html>`;

  const { error } = await sendEmail(opts.to, subject, text, html);
  return error ? { sent: false, error } : { sent: true };
}
