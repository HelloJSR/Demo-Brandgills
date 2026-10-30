import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import type { createClient } from "@/lib/supabase/server";
import { isEmailProviderConnected, sendEmail } from "@/lib/email";
import type { EmailSettings } from "@/lib/email-suite/types";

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
  subject: string;
  body: string;
}

/**
 * Hands queued rows to the e-mail provider and records the result. Without a
 * provider (or while the brand is paused) the rows stay as they are.
 * Returns how many went out and how many failed.
 */
export async function sendQueued(db: Db, queued: OutgoingRow[], settings: SenderSettings, brandName: string): Promise<{ sent: number; failed: number }> {
  let rows = queued;
  if (!rows.length || !isEmailProviderConnected() || settings.paused) return { sent: 0, failed: 0 };
  // A campaign or automation email needs a contact to carry the unsubscribe link; if the contact was deleted meanwhile, don't send.
  const orphans = rows.filter((r) => r.kind !== "direct" && !r.contact_id);
  if (orphans.length) {
    await db.from("email_messages").update({ status: "skipped", error: "Contact was removed" }).in("id", orphans.map((r) => r.id));
    rows = rows.filter((r) => !orphans.includes(r));
  }
  let sent = 0;
  let failed = 0;
  // A few at a time: fast enough for a real list, gentle on the provider.
  for (let i = 0; i < rows.length; i += 5) {
    await Promise.all(
      rows.slice(i, i + 5).map(async (row) => {
        const { text, html, unsubscribe } = renderEmail(row.body, settings, brandName, row.kind === "direct" ? null : row.contact_id);
        const { error, id } = await sendEmail(row.to_email, row.subject, text, html, {
          sender: "marketing",
          fromName: settings.sender_name || brandName,
          replyTo: settings.reply_to ?? undefined,
          unsubscribeUrl: unsubscribe ?? undefined,
        });
        await db
          .from("email_messages")
          .update(error ? { status: "failed", error: error.slice(0, 300) } : { status: "sent", error: null, provider_message_id: id ?? null })
          .eq("id", row.id);
        if (error) failed++;
        else sent++;
      }),
    );
  }
  return { sent, failed };
}
