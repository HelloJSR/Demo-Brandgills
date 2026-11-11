import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { isEmailProviderConnected, sendEmail } from "@/lib/email";
import { appOrigin, oneTimePassword } from "@/lib/sales-agents";
import { MUST_CHANGE_PASSWORD } from "@/lib/first-login";

// Password resets for every portal (creator, brand, agency, sales):
//  * a reset link the person opens to choose a new password, or
//  * a one-time password the admin creates; the person must replace it
//    the moment they sign in (lib/first-login.ts + middleware).
// Both are e-mailed from BrandGills' own mail provider. Without one, the
// link goes out through Supabase's built-in mailer, and the admin is shown
// the link / password to pass on.

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

function mailHtml(opts: { first: string; intro: string; button: { label: string; url: string }; boxes?: { label: string; value: string }[]; footer: string }) {
  const boxes = (opts.boxes ?? [])
    .map(
      (b) =>
        `<td style="padding:10px 12px;border-radius:10px;background:#fbf4e2;border:1px solid #ecdcb2;vertical-align:top"><div style="font-size:11px;color:#8c8471">${esc(b.label)}</div><div style="font-size:15px;font-weight:700;margin-top:3px;font-family:Consolas,monospace">${esc(b.value)}</div></td>`,
    )
    .join("");
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f2ee;font-family:Arial,Helvetica,sans-serif;color:#211d15">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e4e4e7;border-radius:14px">
<tr><td style="padding:24px 26px;font-size:14px;line-height:1.55">
<div style="font-size:20px;font-weight:800;margin-bottom:14px">BrandGills<span style="color:#d9a856">.</span></div>
<p style="margin:0 0 10px">Hi ${esc(opts.first)},</p>
<p style="margin:0 0 14px">${esc(opts.intro)}</p>
${boxes ? `<table role="presentation" width="100%" cellspacing="6" cellpadding="0" style="margin:0 -6px 14px"><tr>${boxes}</tr></table>` : ""}
<a href="${esc(opts.button.url)}" style="display:inline-block;padding:11px 20px;border-radius:8px;background:#f5bb27;color:#111820;font-weight:700;text-decoration:none">${esc(opts.button.label)}</a>
<p style="margin:16px 0 0;font-size:12px;color:#8c8471">${esc(opts.footer)}</p>
</td></tr></table></body></html>`;
}

async function accountOf(userId: string): Promise<{ email: string; name: string } | null> {
  const admin = createAdminClient();
  const [{ data: auth }, { data: profile }] = await Promise.all([
    admin.auth.admin.getUserById(userId),
    admin.from("profiles").select("full_name, business_name, username").eq("id", userId).maybeSingle(),
  ]);
  const email = auth.user?.email;
  if (!email) return null;
  const p = (profile ?? {}) as { full_name?: string | null; business_name?: string | null; username?: string | null };
  return { email, name: p.full_name || p.business_name || p.username || email.split("@")[0] };
}

export type ResetLinkResult = { ok: true; emailed: boolean; email: string; via: "brandgills" | "supabase"; link?: string } | { ok: false; error: string };

/** E-mails a "choose a new password" link. `link` is returned when the person must be sent it some other way. */
export async function sendPasswordResetLink(email: string, opts: { name?: string; byAdmin?: boolean } = {}): Promise<ResetLinkResult> {
  const admin = createAdminClient();
  const origin = await appOrigin();
  const resetUrl = `${origin}/reset-password`;

  if (!isEmailProviderConnected()) {
    // No mail provider of our own: Supabase sends its standard reset e-mail.
    const { error } = await admin.auth.resetPasswordForEmail(email, { redirectTo: resetUrl });
    if (error) return { ok: false, error: /rate|seconds/i.test(error.message) ? "A reset e-mail was sent a moment ago. Wait a minute, then try again." : error.message };
    return { ok: true, emailed: true, email, via: "supabase" };
  }

  const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo: resetUrl } });
  const hash = data?.properties?.hashed_token;
  if (error || !hash) return { ok: false, error: error?.message ?? "Could not create a reset link." };
  const link = `${resetUrl}?token_hash=${encodeURIComponent(hash)}&type=recovery`;

  const first = (opts.name ?? email.split("@")[0]).split(" ")[0];
  const intro = opts.byAdmin
    ? "BrandGills support sent you a link to choose a new password for your account."
    : "We received a request to reset the password of your BrandGills account.";
  const text = [`Hi ${first},`, "", intro, "", `Choose a new password: ${link}`, "", "The link works once and expires soon. If you didn't ask for this, you can ignore this e-mail; your password stays the same."].join("\n");
  const html = mailHtml({
    first,
    intro: `${intro} Click the button below to choose a new one.`,
    button: { label: "Choose a new password", url: link },
    footer: "The link works once and expires soon. If you didn't ask for this, ignore this e-mail and your password stays the same. BrandGills will never ask you for your password.",
  });
  const sent = await sendEmail(email, "Reset your BrandGills AI password", text, html);
  return sent.error ? { ok: true, emailed: false, email, via: "brandgills", link } : { ok: true, emailed: true, email, via: "brandgills" };
}

/** Reset link for an account, by id (Admin → user page). */
export async function sendPasswordResetLinkTo(userId: string): Promise<ResetLinkResult> {
  const account = await accountOf(userId);
  if (!account) return { ok: false, error: "This account has no e-mail address." };
  return sendPasswordResetLink(account.email, { name: account.name, byAdmin: true });
}

export type TempPasswordResult = { ok: true; emailed: boolean; email: string; password?: string } | { ok: false; error: string };

/** Sets a one-time password the person must replace at their next sign-in, and e-mails it. */
export async function setTemporaryPassword(userId: string): Promise<TempPasswordResult> {
  const account = await accountOf(userId);
  if (!account) return { ok: false, error: "This account has no e-mail address." };
  const password = oneTimePassword();
  const { error } = await createAdminClient().auth.admin.updateUserById(userId, { password, app_metadata: { [MUST_CHANGE_PASSWORD]: true } });
  if (error) return { ok: false, error: error.message };

  const first = account.name.split(" ")[0];
  const loginUrl = `${await appOrigin()}/login`;
  const intro = "BrandGills support set a new one-time password for your account.";
  const text = [`Hi ${first},`, "", intro, "", `Sign in: ${loginUrl}`, `E-mail: ${account.email}`, `One-time password: ${password}`, "", "You'll choose your own password as soon as you sign in; the one-time password then stops working.", "BrandGills will never ask you for your password."].join("\n");
  const html = mailHtml({
    first,
    intro: `${intro} Use it to sign in, then choose your own password straight away.`,
    boxes: [
      { label: "E-mail", value: account.email },
      { label: "One-time password", value: password },
    ],
    button: { label: "Sign in to BrandGills", url: loginUrl },
    footer: "The one-time password stops working once you choose your own. BrandGills will never ask you for your password.",
  });
  const sent = isEmailProviderConnected() ? await sendEmail(account.email, "Your new BrandGills AI password", text, html) : { error: "No mail provider" };
  return sent.error ? { ok: true, emailed: false, email: account.email, password } : { ok: true, emailed: true, email: account.email };
}
