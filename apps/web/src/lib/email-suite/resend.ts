import "server-only";

// Resend (https://resend.com/docs/api-reference) sends Email Marketing mail: campaigns,
// automations and one-to-one emails brands send to their own customers. BrandGills'
// own mail (sign-in, notifications, invoices) still goes through lib/email.ts.

const API = "https://api.resend.com";
/** Resend accepts at most 100 emails in one batch request. */
export const RESEND_BATCH = 100;

export const resendConnected = () => Boolean(process.env.RESEND_API_KEY);

/** The address marketing mail is sent from; the brand's name is shown with it. Needs a domain verified in Resend. */
export function marketingFromAddress(): string {
  const configured = process.env.RESEND_FROM_ADDRESS || "noreply@brandgills.ai";
  return configured.match(/<([^>]+)>/)?.[1] ?? configured;
}

export interface ResendEmail {
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
  reply_to?: string;
  headers?: Record<string, string>;
  tags?: { name: string; value: string }[];
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sends up to 100 emails in one request. Retries when Resend is busy (429) or briefly down (5xx). */
export async function resendBatch(emails: ResendEmail[]): Promise<{ ids: string[] } | { error: string }> {
  if (!emails.length) return { ids: [] };
  if (emails.length > RESEND_BATCH) return { error: `At most ${RESEND_BATCH} emails per batch.` };
  let lastError = "Resend did not answer.";
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(`${API}/emails/batch`, {
        method: "POST",
        headers: { authorization: `Bearer ${process.env.RESEND_API_KEY ?? ""}`, "content-type": "application/json" },
        body: JSON.stringify(emails),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: { id: string }[]; message?: string; name?: string };
      if (res.ok) return { ids: (json.data ?? []).map((d) => d.id) };
      lastError = `Resend ${res.status}: ${json.message || json.name || "request failed"}`;
      if (res.status !== 429 && res.status < 500) return { error: lastError };
    } catch (e) {
      lastError = `Resend: ${e instanceof Error ? e.message : "network error"}`;
    }
    await wait(600 * 2 ** attempt);
  }
  return { error: lastError };
}
