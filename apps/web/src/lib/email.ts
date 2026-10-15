// Platform-level transactional/marketing email sending via Resend's REST
// API (plain fetch — no SDK needed for a single-endpoint call). This is
// separate from Supabase Auth's own SMTP relay (also Resend, configured
// in the Supabase dashboard for OTP emails only) — this is app code
// calling Resend directly for brand-initiated marketing broadcasts.
// Configured once by the platform owner via env vars; every brand shares
// the same connection, same as how a single Stripe/Resend account
// usually backs an entire SaaS rather than each customer bringing their
// own.
const RESEND_API_URL = "https://api.resend.com/emails";

export function isEmailProviderConnected(): boolean {
  return !!process.env.RESEND_API_KEY && !!process.env.RESEND_FROM_EMAIL;
}

export interface SendEmailOptions {
  /** Shown as the sender's name; the address stays the platform's verified one. */
  fromName?: string;
  replyTo?: string;
  /** Adds the List-Unsubscribe header mail apps use for their "Unsubscribe" button. */
  unsubscribeUrl?: string;
}

export async function sendEmail(to: string, subject: string, text: string, html?: string, options: SendEmailOptions = {}): Promise<{ error?: string; id?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  const configured = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !configured) return { error: "Email provider not configured." };

  // RESEND_FROM_EMAIL is either "me@x.com" or "Name <me@x.com>".
  const address = configured.match(/<([^>]+)>/)?.[1] ?? configured;
  const fromName = options.fromName?.replace(/["<>\r\n]/g, "").trim();
  const from = fromName ? `${fromName} <${address}>` : configured;

  const res = await fetch(RESEND_API_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to,
      subject,
      text,
      ...(html ? { html } : {}),
      ...(options.replyTo ? { reply_to: options.replyTo } : {}),
      ...(options.unsubscribeUrl ? { headers: { "List-Unsubscribe": `<${options.unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    return { error: `Resend API error (${res.status}): ${body || res.statusText}` };
  }
  const json = (await res.json().catch(() => null)) as { id?: string } | null;
  return { id: json?.id };
}
