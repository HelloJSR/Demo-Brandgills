import { createAdminClient } from "@/lib/supabase/admin";

// One creator identity = one BrandGills account. Helpers shared by the social
// connect flows, sign-up and the admin duplicate-accounts page.

/** Platforms that can only be connected by logging in (or proving ownership)
 *  — never by typing a handle, so nobody can claim a channel that isn't theirs. */
export const VERIFIED_ONLY_PLATFORMS = new Set(["Instagram", "Facebook", "YouTube"]);

/** "@Riya.Style", "https://www.instagram.com/riya.style/?hl=en" and
 *  "riya.style" all become "riya.style"; websites are keyed by host.
 *  Keep in step with normalize_social_handle() in migration 0054. */
export function normalizeHandle(platform: string, raw: string): string {
  let v = raw.trim().toLowerCase();
  if (platform === "Website") {
    v = v.replace(/^https?:\/\/(www\.)?/, "");
    return v.replace(/[/?#].*$/, "");
  }
  v = v.replace(/^https?:\/\/(www\.|m\.)?/, "");
  v = v.replace(/^[a-z0-9.-]+\.[a-z]{2,}\/(in\/|channel\/|c\/|user\/|company\/|add\/)?/, "");
  v = v.replace(/[/?#].*$/, "");
  return v.replace(/^@/, "");
}

/** Who already has this handle on a BrandGills account (other than `exceptProfileId`)? */
export async function findHandleOwner(platform: string, handleKey: string, exceptProfileId: string): Promise<string | null> {
  if (!handleKey) return null;
  const { data } = await createAdminClient()
    .from("social_accounts")
    .select("creator_id")
    .eq("platform", platform)
    .eq("handle_key", handleKey)
    .neq("creator_id", exceptProfileId)
    .limit(1);
  return data?.[0]?.creator_id ?? null;
}

/** Who already has this exact platform account (OAuth id / YouTube channel id) connected? */
export async function findPlatformAccountOwner(platform: string, platformAccountId: string, exceptProfileId: string): Promise<string | null> {
  if (!platformAccountId) return null;
  const { data } = await createAdminClient()
    .from("social_accounts")
    .select("creator_id")
    .eq("platform", platform)
    .eq("platform_account_id", platformAccountId)
    .neq("creator_id", exceptProfileId)
    .limit(1);
  return data?.[0]?.creator_id ?? null;
}

export const ALREADY_LINKED_MESSAGE =
  "This account is already linked to another BrandGills profile. Each creator can only use one BrandGills account — if this is your channel, contact Support and we'll help you move it.";

/** Postgres unique-violation (a second account grabbed the handle between our check and the save). */
export const isUniqueViolation = (error: { code?: string } | null | undefined) => error?.code === "23505";

/** The proof-of-ownership code a creator puts in their YouTube channel description. */
export function ownershipCode(profileId: string): string {
  return `BG-${profileId.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

// Throw-away mailbox domains — a classic way to open many accounts.
const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "guerrillamail.net", "guerrillamail.org", "sharklasers.com", "grr.la", "10minutemail.com", "10minutemail.net",
  "tempmail.com", "temp-mail.org", "temp-mail.io", "tempmail.net", "tempmailo.com", "throwawaymail.com", "yopmail.com", "yopmail.net", "yopmail.fr",
  "trashmail.com", "trashmail.net", "getnada.com", "nada.email", "dispostable.com", "maildrop.cc", "fakeinbox.com", "mailnesia.com", "mintemail.com",
  "mohmal.com", "emailondeck.com", "burnermail.io", "spamgourmet.com", "mytemp.email", "moakt.com", "tmpmail.org", "tmpmail.net", "discard.email",
  "dropmail.me", "inboxkitten.com", "mailcatch.com", "spambox.us", "33mail.com", "anonaddy.me", "mail.tm", "emltmp.com", "tempinbox.com", "fexbox.org",
  "linshiyouxiang.net", "mailpoof.com", "harakirimail.com", "mailforspam.com", "tempr.email", "temporary-mail.net", "owlymail.com", "luxusmail.org",
]);

export function isDisposableEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  return DISPOSABLE_DOMAINS.has(domain);
}
