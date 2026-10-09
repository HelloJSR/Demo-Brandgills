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

export async function sendEmail(to: string, subject: string, text: string, html?: string): Promise<{ error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) return { error: "Email provider not configured." };

  const res = await fetch(RESEND_API_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject, text, ...(html ? { html } : {}) }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    return { error: `Resend API error (${res.status}): ${body || res.statusText}` };
  }
  return {};
}
