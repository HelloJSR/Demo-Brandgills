import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import type { createClient } from "@/lib/supabase/server";
import { isEmailProviderConnected, sendEmail } from "@/lib/email";
import type { EmailSettings } from "@/lib/email-suite/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { RESEND_BATCH, marketingFromAddress, resendBatch, resendConnected } from "@/lib/email-suite/resend";

// The sending side of the Email Marketing suite. Every email is saved as a row
// in email_messages first (queued), then handed to Resend. Without a provider
// the row simply stays queued, so nothing is ever pretended to be delivered.

type Db = Awaited<ReturnType<typeof createClient>>;

export type SenderSettings = Pick<EmailSettings, "sender_name" | "reply_to" | "signature" | "footer" | "paused">;

const secret = () => process.env.EMAIL_UNSUBSCRIBE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "brandgills-email";

/** Signs a contact id, so an unsubscribe link can't be guessed for somebody else. */
export function unsubscribeToken(contactId: string): string {
  return createHmac("sha256", secret()).update(`unsub:${contactId}`).digest("hex").slice(0, 32);
}

export function validUnsubscribeToken(contactId: string, token: string): boolean {
  const a = Buffer.from(unsubscribeToken(contactId));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function unsubscribeUrl(contactId: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
  return `${base}/api/email/unsubscribe?c=${contactId}&t=${unsubscribeToken(contactId)}`;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const paragraphs = (text: string) =>
  text
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px">${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");

/** The plain-text and HTML versions of one email. `contactId` adds the unsubscribe footer (marketing mail). */
export function renderEmail(body: string, settings: SenderSettings, brandName: string, contactId: string | null): { text: string; html: string; unsubscribe: string | null } {
  const unsubscribe = contactId ? unsubscribeUrl(contactId) : null;
  const footer = [settings.footer?.trim(), `Sent by ${brandName} through BrandGills.`].filter(Boolean).join("\n");
  const text = [body.trim(), settings.signature?.trim() ? `\n${settings.signature.trim()}` : "", unsubscribe ? `\n--\n${footer}\nUnsubscribe: ${unsubscribe}` : ""].join("\n").trim();
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1a1a1a;max-width:560px;margin:0 auto;padding:24px">` +
    paragraphs(body) +
    (settings.signature?.trim() ? `<p style="margin:18px 0 0;color:#444">${esc(settings.signature.trim()).replace(/\n/g, "<br>")}</p>` : "") +
    (unsubscribe ? `<hr style="border:0;border-top:1px solid #e5e5e5;margin:26px 0 14px"><p style="margin:0;font-size:12px;color:#777">${esc(footer).replace(/\n/g, "<br>")}<br><a href="${unsubscribe}" style="color:#777">Unsubscribe</a></p>` : "") +
    `</div>`;
  return { text, html, unsubscribe };
}

export interface OutgoingRow {
  id: string;
  contact_id: string | null;
  kind: "campaign" | "automation" | "direct";
  to_email: string;
  to_name?: string | null;
  subject: string;
  body: string;
}

/** Marketing mail can go out: Resend is set up, or (fallback) BrandGills' own SMTP mailboxes. */
export function isMarketingEmailLive(): boolean {
  return resendConnected() || isEmailProviderConnected();
}

// ---------------------------------------------------------------------------
// Sending limits and suppressions (admin-managed, read with the service role)
// ---------------------------------------------------------------------------

/** Emails a brand may send in any 24 hours unless an admin sets another figure. */
export const DEFAULT_DAILY_LIMIT = 500;

export interface SendingStatus {
  limit: number;
  sentToday: number;
  remaining: number;
  suspended: boolean;
  reason: string | null;
}

export async function sendingStatus(brandId: string): Promise<SendingStatus> {
  const admin = createAdminClient();
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { data: row } = await admin.from("email_sending_limits").select("daily_limit, suspended, suspended_reason").eq("brand_id", brandId).maybeSingle();
  const limit = typeof row?.daily_limit === "number" ? row.daily_limit : DEFAULT_DAILY_LIMIT;
  let sentToday = 0;
  const bySentAt = await admin.from("email_messages").select("id", { count: "exact", head: true }).eq("brand_id", brandId).gte("sent_at", since);
  if (!bySentAt.error) sentToday = bySentAt.count ?? 0;
  else {
    // Before migration 0117 there is no sent_at: count what was sent from rows made today.
    const byCreated = await admin.from("email_messages").select("id", { count: "exact", head: true }).eq("brand_id", brandId).eq("status", "sent").gte("created_at", since);
    sentToday = byCreated.count ?? 0;
  }
  return { limit, sentToday, remaining: Math.max(0, limit - sentToday), suspended: Boolean(row?.suspended), reason: (row?.suspended_reason as string | null) ?? null };
}

/** Of these addresses, the ones nobody may email again (bounced or marked as spam). */
async function suppressedAmong(emails: string[]): Promise<Set<string>> {
  if (!emails.length) return new Set();
  const { data, error } = await createAdminClient().from("email_suppressions").select("email").in("email", [...new Set(emails.map((e) => e.toLowerCase()))]);
  if (error) return new Set();
  return new Set((data ?? []).map((r) => String(r.email)));
}

// ---------------------------------------------------------------------------
// Designed (HTML) emails
// ---------------------------------------------------------------------------

/** A builder-made email, personalised, with the brand's footer and the unsubscribe link added at the end. */
export function renderDesigned(html: string, settings: SenderSettings, brandName: string, contactId: string | null, name: string | null): { html: string; unsubscribe: string | null } {
  const vars = { name: name ? esc(name) : null, brandName: esc(brandName) };
  const full = (vars.name ?? "").trim();
  let out = html
    .replaceAll("{{first_name}}", full.split(/\s+/)[0] || "there")
    .replaceAll("{{name}}", full || "there")
    .replaceAll("{{creator_name}}", full || "there")
    .replaceAll("{{brand_name}}", vars.brandName);
  const unsubscribe = contactId ? unsubscribeUrl(contactId) : null;
  if (unsubscribe) {
    const footer = [settings.footer?.trim(), `Sent by ${brandName} through BrandGills.`].filter(Boolean).join("\n");
    const block = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:16px 24px 28px;font-size:12px;line-height:1.5;color:#777;text-align:center">${esc(footer).replace(/\n/g, "<br>")}<br><a href="${unsubscribe}" style="color:#777">Unsubscribe</a></div>`;
    out = /<\/body>/i.test(out) ? out.replace(/<\/body>/i, `${block}</body>`) : out + block;
  }
  return { html: out, unsubscribe };
}

/** Plain-text version of an HTML email, for mail apps that don't show HTML. */
function htmlToText(html: string): string {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

export interface SendOptions {
  /** The brand sending: applies its daily limit and suspension. */
  brandId: string;
  /** The builder-made HTML of a campaign; replaces the plain body's HTML. */
  html?: string | null;
}

export interface SendOutcome {
  sent: number;
  failed: number;
  /** Rows left queued because of the daily limit or a suspension. */
  held: number;
  heldFor?: "limit" | "suspended";
}

async function markSent(db: Db, id: string, providerId: string | null) {
  const base = { status: "sent", error: null, provider_message_id: providerId };
  const { error } = await db.from("email_messages").update({ ...base, sent_at: new Date().toISOString() }).eq("id", id);
  if (error && /sent_at/.test(error.message)) await db.from("email_messages").update(base).eq("id", id);
}

/**
 * Hands queued rows to the e-mail provider and records the result. Without a
 * provider (or while the brand is paused) the rows stay as they are. Rows past
 * the brand's daily limit stay queued too, and go out with the next send.
 */
export async function sendQueued(db: Db, queued: OutgoingRow[], settings: SenderSettings, brandName: string, opts: SendOptions): Promise<SendOutcome> {
  let rows = queued;
  if (!rows.length || !isMarketingEmailLive() || settings.paused) return { sent: 0, failed: 0, held: 0 };
  // A campaign or automation email needs a contact to carry the unsubscribe link; if the contact was deleted meanwhile, don't send.
  const orphans = rows.filter((r) => r.kind !== "direct" && !r.contact_id);
  if (orphans.length) {
    await db.from("email_messages").update({ status: "skipped", error: "Contact was removed" }).in("id", orphans.map((r) => r.id));
    rows = rows.filter((r) => !orphans.includes(r));
  }
  // Addresses that bounced or complained before, for any brand.
  const blocked = await suppressedAmong(rows.map((r) => r.to_email));
  if (blocked.size) {
    const out = rows.filter((r) => blocked.has(r.to_email.toLowerCase()));
    await db.from("email_messages").update({ status: "skipped", error: "Address bounced or reported spam before" }).in("id", out.map((r) => r.id));
    rows = rows.filter((r) => !blocked.has(r.to_email.toLowerCase()));
  }
  const status = await sendingStatus(opts.brandId);
  if (status.suspended) return { sent: 0, failed: 0, held: rows.length, heldFor: "suspended" };
  const held = Math.max(0, rows.length - status.remaining);
  rows = rows.slice(0, status.remaining);

  const prepared = rows.map((row) => {
    const contactId = row.kind === "direct" ? null : row.contact_id;
    if (opts.html) {
      const { html, unsubscribe } = renderDesigned(opts.html, settings, brandName, contactId, row.to_name ?? null);
      return { row, html, text: htmlToText(html), unsubscribe };
    }
    const { text, html, unsubscribe } = renderEmail(row.body, settings, brandName, contactId);
    return { row, html, text, unsubscribe };
  });

  let sent = 0;
  let failed = 0;
  const fromName = (settings.sender_name || brandName).replace(/["<>\r\n]/g, "").trim() || "BrandGills";

  if (resendConnected()) {
    const from = `${fromName} <${marketingFromAddress()}>`;
    for (let i = 0; i < prepared.length; i += RESEND_BATCH) {
      const chunk = prepared.slice(i, i + RESEND_BATCH);
      const res = await resendBatch(
        chunk.map((p) => ({
          from,
          to: [p.row.to_email],
          subject: p.row.subject,
          text: p.text,
          html: p.html,
          ...(settings.reply_to ? { reply_to: settings.reply_to } : {}),
          ...(p.unsubscribe ? { headers: { "List-Unsubscribe": `<${p.unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
          tags: [
            { name: "message_id", value: p.row.id },
            { name: "brand_id", value: opts.brandId },
          ],
        })),
      );
      if ("error" in res) {
        await db.from("email_messages").update({ status: "failed", error: res.error.slice(0, 300) }).in("id", chunk.map((p) => p.row.id));
        failed += chunk.length;
        continue;
      }
      await Promise.all(chunk.map((p, k) => markSent(db, p.row.id, res.ids[k] ?? null)));
      sent += chunk.length;
    }
  } else {
    // Fallback: BrandGills' own SMTP mailboxes, a few at a time.
    for (let i = 0; i < prepared.length; i += 5) {
      await Promise.all(
        prepared.slice(i, i + 5).map(async (p) => {
          const { error, id } = await sendEmail(p.row.to_email, p.row.subject, p.text, p.html, {
            sender: "marketing",
            fromName,
            replyTo: settings.reply_to ?? undefined,
            unsubscribeUrl: p.unsubscribe ?? undefined,
          });
          if (error) {
            await db.from("email_messages").update({ status: "failed", error: error.slice(0, 300) }).eq("id", p.row.id);
            failed++;
          } else {
            await markSent(db, p.row.id, id ?? null);
            sent++;
          }
        }),
      );
    }
  }
  return { sent, failed, held, ...(held ? { heldFor: "limit" as const } : {}) };
}
