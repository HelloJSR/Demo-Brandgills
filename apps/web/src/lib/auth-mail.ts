import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { isEmailProviderConnected, sendEmail, senderFor } from "@/lib/email";
import { renderEmail } from "@/lib/email-template";
import { getPlatformSettings } from "@/lib/platform-settings";
import { appOrigin } from "@/lib/sales-agents";

// Sign-up codes and invitations, e-mailed from BrandGills' own mailbox (Hostinger).
// Supabase only creates the one-time code / link (generateLink sends nothing), so
// none of this depends on the SMTP settings inside the Supabase dashboard.
// Without a connected mailbox the callers fall back to Supabase's own mailer.

export const ownMailReady = isEmailProviderConnected;

const supportAddress = () => senderFor("general").match(/<([^>]+)>/)?.[1] ?? "info@brandgills.ai";

async function footer() {
  const b = (await getPlatformSettings()).billing;
  return { company: b.company_name || "BrandGills Ventures F.Z.E.", address: b.address || undefined, taxId: b.tax_id || undefined, supportEmail: supportAddress() };
}

const firstName = (name: string) => {
  const f = name.trim().split(/\s+/)[0] ?? "";
  return f ? f.charAt(0).toUpperCase() + f.slice(1) : "";
};

/** The 6-digit sign-up code. */
export async function sendVerificationCode(to: string, name: string, code: string): Promise<{ error?: string }> {
  const first = firstName(name);
  const greeting = first ? `Hi ${first},` : "Hello,";
  const html = renderEmail({
    preheader: `Your BrandGills verification code is ${code}.`,
    eyebrow: "Verify your e-mail",
    title: "Your verification code",
    hero: { status: "Enter this code on the verification page", amount: code },
    body: [greeting, "Use the code above to finish creating your BrandGills account. It works once and expires in an hour."],
    next: { title: "Didn't sign up?", text: "You can ignore this e-mail. Nobody can use your address without this code." },
    footer: { ...(await footer()), note: "You're receiving this because someone used this e-mail address to sign up on BrandGills." },
  });
  const text = [greeting, "", `Your BrandGills verification code: ${code}`, "", "Enter it on the verification page to finish creating your account. It works once and expires in an hour.", "", "If you didn't sign up, ignore this e-mail."].join("\n");
  const sent = await sendEmail(to, `${code} is your BrandGills verification code`, text, html, { sender: "general" });
  return sent.error ? { error: sent.error } : {};
}

/** The 6-digit sign-in code (Login with OTP). */
async function sendLoginCodeEmail(to: string, name: string, code: string): Promise<{ error?: string }> {
  const first = firstName(name);
  const greeting = first ? `Hi ${first},` : "Hello,";
  const html = renderEmail({
    preheader: `Your BrandGills sign-in code is ${code}.`,
    eyebrow: "Sign in",
    title: "Your sign-in code",
    hero: { status: "Enter this code on the sign-in page", amount: code },
    body: [greeting, "Use the code above to sign in to BrandGills. It works once and expires in an hour. Never share it with anyone — BrandGills staff will never ask for it."],
    next: { title: "Didn't try to sign in?", text: "Someone may have typed your e-mail address. Nobody can sign in without this code, but if this keeps happening, change your password." },
    footer: { ...(await footer()), note: "You're receiving this because a sign-in code was requested for this e-mail address on BrandGills." },
  });
  const text = [greeting, "", `Your BrandGills sign-in code: ${code}`, "", "Enter it on the sign-in page. It works once and expires in an hour. Never share it with anyone.", "", "If you didn't try to sign in, you can ignore this e-mail."].join("\n");
  const sent = await sendEmail(to, `${code} is your BrandGills sign-in code`, text, html, { sender: "general" });
  return sent.error ? { error: sent.error } : {};
}

/**
 * E-mails a sign-in code to an existing, confirmed account. Unknown addresses get
 * the same "ok" answer (and no e-mail), so this can't be used to find out who has
 * an account — and no account is ever created here.
 */
export async function issueLoginCode(email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = createAdminClient();
  // Look the address up first: generating a link for an unknown address would create a user.
  const { data: found, error: lookupError } = await admin.rpc("find_profiles_by_email", { p_emails: [email] });
  if (lookupError) {
    console.error(`[auth-mail] sign-in code lookup failed (run migration 0073): ${lookupError.message}`);
    return { ok: false, error: "Login with OTP isn't available right now. Sign in with your password." };
  }
  if (!(found as unknown[] | null)?.length) return { ok: true };

  const gen = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const user = gen.data?.user;
  const code = gen.data?.properties?.email_otp;
  if (gen.error || !user || !code) return { ok: false, error: "Couldn't create a sign-in code. Try again in a moment." };
  // An address that never finished sign-up verifies on the sign-up screen instead.
  if (!user.email_confirmed_at) return { ok: true };
  const name = String(user.user_metadata?.business_name || user.user_metadata?.full_name || "");
  const sent = await sendLoginCodeEmail(email, name, code);
  if (sent.error) {
    console.error(`[auth-mail] sign-in code to ${email} failed: ${sent.error}`);
    return { ok: false, error: "We couldn't send the code. Please try again in a moment." };
  }
  return { ok: true };
}

/** "Set your password" invitation (sales team, admin team, brand workspace members). */
export async function sendInviteEmail(to: string, name: string, link: string, opts: { as: string; by?: string }): Promise<{ error?: string }> {
  const first = firstName(name);
  const greeting = first ? `Hi ${first},` : "Hello,";
  const who = opts.by ? `${opts.by} invited you` : "You've been invited";
  const html = renderEmail({
    preheader: `${who} to join BrandGills as ${opts.as}.`,
    eyebrow: "You're invited",
    title: "Set up your BrandGills account",
    body: [greeting, `${who} to join BrandGills as ${opts.as}. Choose your password to get started.`],
    cta: { label: "Set your password", url: link },
    next: { title: "Link not working?", text: `Ask whoever invited you to send it again, or write to ${supportAddress()}.` },
    footer: { ...(await footer()), note: "You're receiving this because someone invited this e-mail address to BrandGills." },
  });
  const text = [greeting, "", `${who} to join BrandGills as ${opts.as}.`, "", `Set your password: ${link}`, "", "The link works once and expires soon."].join("\n");
  const sent = await sendEmail(to, "You're invited to BrandGills AI", text, html, { sender: "general" });
  return sent.error ? { error: sent.error } : {};
}

export type SignupCode = { ok: true } | { ok: false; error: string; exists?: boolean };

/**
 * Creates the account (or refreshes one that never confirmed) and e-mails its
 * sign-up code. An address that already has a confirmed account gets `exists`.
 */
export async function issueSignupCode(email: string, password: string, metadata: Record<string, unknown>): Promise<SignupCode> {
  const admin = createAdminClient();
  const name = String(metadata.business_name || metadata.full_name || "");

  const created = await admin.auth.admin.generateLink({ type: "signup", email, password, options: { data: metadata } });
  let code = created.data?.properties?.email_otp;

  if (created.error && /already been registered|already exists|email_exists/i.test(`${created.error.message} ${(created.error as { code?: string }).code ?? ""}`)) {
    // Known address: a confirmed account must sign in; one that never confirmed gets a fresh code.
    const again = await admin.auth.admin.generateLink({ type: "magiclink", email });
    const user = again.data?.user;
    if (again.error || !user) return { ok: false, error: "Couldn't send the code. Try again in a moment." };
    if (user.email_confirmed_at) return { ok: false, exists: true, error: "An account with this e-mail already exists. Sign in instead, or use Forgot password." };
    // They're signing up again, so the password and details they just chose win.
    await admin.auth.admin.updateUserById(user.id, { password, user_metadata: metadata });
    code = again.data?.properties?.email_otp;
  } else if (created.error) {
    return { ok: false, error: created.error.message };
  }

  if (!code) return { ok: false, error: "Couldn't create a verification code. Try again in a moment." };
  const sent = await sendVerificationCode(email, name, code);
  if (sent.error) {
    console.error(`[auth-mail] verification code to ${email} failed: ${sent.error}`);
    return { ok: false, error: "We couldn't send the verification e-mail. Please try again in a moment." };
  }
  return { ok: true };
}

/** A fresh sign-up code for an address that hasn't confirmed yet. */
export async function resendSignupCode(email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = createAdminClient();
  const gen = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const user = gen.data?.user;
  const code = gen.data?.properties?.email_otp;
  // Same answer for unknown or already-confirmed addresses, so this can't be used to find out who is registered.
  if (gen.error || !user || !code || user.email_confirmed_at) return { ok: true };
  const name = String(user.user_metadata?.business_name || user.user_metadata?.full_name || "");
  const sent = await sendVerificationCode(email, name, code);
  if (sent.error) {
    console.error(`[auth-mail] verification code to ${email} failed: ${sent.error}`);
    return { ok: false, error: "We couldn't send the e-mail. Please try again in a moment." };
  }
  return { ok: true };
}

type InviteResult = { data: { user: { id: string; email?: string } | null }; error: { message: string } | null; emailError?: string };

/**
 * Creates the login and e-mails the "set your password" link — through
 * BrandGills' own mailbox when it's connected, otherwise Supabase's invite mail.
 * `emailError` is set when the login exists but the e-mail couldn't be sent.
 */
export async function inviteByEmail(email: string, data: Record<string, unknown>, opts: { name: string; as: string; by?: string }): Promise<InviteResult> {
  const admin = createAdminClient();
  const redirectTo = `${await appOrigin()}/accept-invite`;
  if (!ownMailReady()) {
    const res = await admin.auth.admin.inviteUserByEmail(email, { data, redirectTo });
    return { data: { user: res.data?.user ?? null }, error: res.error ? { message: res.error.message } : null };
  }
  const gen = await admin.auth.admin.generateLink({ type: "invite", email, options: { data, redirectTo } });
  const user = gen.data?.user ?? null;
  const hash = gen.data?.properties?.hashed_token;
  if (gen.error || !user || !hash) return { data: { user: null }, error: { message: gen.error?.message ?? "Couldn't create the invite." } };
  const link = `${await appOrigin()}/accept-invite?token_hash=${encodeURIComponent(hash)}&type=invite`;
  const sent = await sendInviteEmail(email, opts.name, link, { as: opts.as, by: opts.by });
  return { data: { user }, error: null, ...(sent.error ? { emailError: sent.error } : {}) };
}

/** Invite for an account that already exists but never accepted (the "Resend invite" button). */
export async function resendInvite(email: string, opts: { name: string; as: string }): Promise<{ error?: string }> {
  const res = await inviteByEmail(email, {}, opts);
  if (res.error) return { error: res.error.message };
  if (res.emailError) return { error: `Couldn't send the e-mail: ${res.emailError}` };
  return {};
}
