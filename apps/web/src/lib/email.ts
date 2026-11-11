import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { EMAIL_BADGE_CID, EMAIL_BADGE_PNG_BASE64, EMAIL_LOGO_CID, EMAIL_LOGO_DARK_CID, EMAIL_LOGO_PNG_BASE64, PDF_LOGO_PNG_BASE64 } from "@/lib/email-logo";

// Platform e-mail, sent through BrandGills' own Hostinger mailboxes over SMTP
// (smtp.hostinger.com, port 465, SSL). Separate from Supabase Auth's own SMTP
// (login / OTP e-mails, set in the Supabase dashboard).
//
// Three mailboxes, one per kind of mail:
//  * marketing — campaigns and announcements          noreply@brandgills.ai
//  * general   — notifications, password resets, etc. info@brandgills.ai
//  * billing   — payments, memberships, invoices       invoice@brandgills.ai
// Each mailbox signs in with its own password (SMTP_PASS_NOREPLY /
// SMTP_PASS_INFO / SMTP_PASS_INVOICE). A mailbox without a password falls back
// to info@, so mail still goes out. The addresses can be overridden with
// EMAIL_FROM_MARKETING / EMAIL_FROM_GENERAL / EMAIL_FROM_BILLING
// ("Name <address>"), and the server with SMTP_HOST / SMTP_PORT.
export type EmailSender = "marketing" | "general" | "billing";

const SENDERS: Record<EmailSender, { env: string; passEnv: string; from: string }> = {
  marketing: { env: "EMAIL_FROM_MARKETING", passEnv: "SMTP_PASS_NOREPLY", from: "BrandGills AI <noreply@brandgills.ai>" },
  general: { env: "EMAIL_FROM_GENERAL", passEnv: "SMTP_PASS_INFO", from: "BrandGills AI <info@brandgills.ai>" },
  billing: { env: "EMAIL_FROM_BILLING", passEnv: "SMTP_PASS_INVOICE", from: "BrandGills AI Billing <invoice@brandgills.ai>" },
};
/** The name people see on BrandGills mail, whatever name an address is configured with. */
const SENDER_NAME: Record<EmailSender, string> = { marketing: "BrandGills AI", general: "BrandGills AI", billing: "BrandGills AI Billing" };
/** Replies to marketing mail go to a mailbox someone reads. */
const REPLY_TO: Record<EmailSender, EmailSender> = { marketing: "general", general: "general", billing: "billing" };

const addressOf = (configured: string) => configured.match(/<([^>]+)>/)?.[1] ?? configured;

/** "Name <address>" (or just the address) that a kind of mail is sent from. */
export function senderFor(kind: EmailSender): string {
  return process.env[SENDERS[kind].env] || SENDERS[kind].from;
}

/** The mailbox that actually sends this kind of mail: its own when it has a password, else info@. */
function mailboxFor(kind: EmailSender): EmailSender | null {
  if (process.env[SENDERS[kind].passEnv]) return kind;
  return process.env[SENDERS.general.passEnv] ? "general" : null;
}

export function isEmailProviderConnected(): boolean {
  return mailboxFor("general") !== null;
}

// One pooled connection per mailbox, kept for the life of the server process.
const transports = new Map<EmailSender, Transporter>();
function transportFor(kind: EmailSender): Transporter {
  let t = transports.get(kind);
  if (!t) {
    const port = Number(process.env.SMTP_PORT) || 465;
    t = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.hostinger.com",
      port,
      secure: port === 465,
      // Introduce ourselves as the domain, not this machine's name.
      name: "brandgills.ai",
      pool: true,
      maxConnections: 3,
      auth: { user: addressOf(senderFor(kind)), pass: process.env[SENDERS[kind].passEnv] },
    });
    transports.set(kind, t);
  }
  return t;
}

export interface SendEmailOptions {
  /** Which BrandGills mailbox it comes from (default: general — info@). */
  sender?: EmailSender;
  /** Shown as the sender's name; the address stays the mailbox's own. */
  fromName?: string;
  /** Where replies go (default: the sender's own mailbox; info@ for marketing). */
  replyTo?: string;
  /** Adds the List-Unsubscribe header mail apps use for their "Unsubscribe" button. */
  unsubscribeUrl?: string;
  /** Files to attach (e.g. the invoice PDF). */
  attachments?: { filename: string; content: Buffer; contentType: string }[];
}

export async function sendEmail(to: string, subject: string, text: string, html?: string, options: SendEmailOptions = {}): Promise<{ error?: string; id?: string; response?: string }> {
  const kind = options.sender ?? "general";
  const mailbox = mailboxFor(kind);
  if (!mailbox) return { error: "Email provider not configured." };

  // Hostinger only sends as the mailbox that signed in.
  const configured = senderFor(mailbox);
  const address = addressOf(configured);
  const fromName = options.fromName?.replace(/["<>\r\n]/g, "").trim();
  const from = `${fromName || SENDER_NAME[kind]} <${address}>`;
  const replyTo = options.replyTo || addressOf(senderFor(REPLY_TO[kind]));

  try {
    const info = await transportFor(mailbox).sendMail({
      from,
      to,
      subject,
      text,
      ...(html ? { html } : {}),
      // The logo travels inside the e-mail (lib/email-template.ts), so it never shows as a broken image.
      attachments: [
        ...(html?.includes(`cid:${EMAIL_LOGO_CID}"`) ? [{ filename: "brandgills.png", content: Buffer.from(EMAIL_LOGO_PNG_BASE64, "base64"), cid: EMAIL_LOGO_CID, contentType: "image/png" }] : []),
        ...(html?.includes(`cid:${EMAIL_BADGE_CID}"`) ? [{ filename: "verified.png", content: Buffer.from(EMAIL_BADGE_PNG_BASE64, "base64"), cid: EMAIL_BADGE_CID, contentType: "image/png" }] : []),
        ...(html?.includes(`cid:${EMAIL_LOGO_DARK_CID}"`) ? [{ filename: "brandgills-dark.png", content: Buffer.from(PDF_LOGO_PNG_BASE64, "base64"), cid: EMAIL_LOGO_DARK_CID, contentType: "image/png" }] : []),
        ...(options.attachments ?? []),
      ],
      replyTo,
      ...(options.unsubscribeUrl ? { headers: { "List-Unsubscribe": `<${options.unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
    });
    return { id: info.messageId, response: info.response };
  } catch (e) {
    return { error: `SMTP error: ${e instanceof Error ? e.message : "could not send"}` };
  }
}

/** Signs in to each mailbox that has a password, without sending anything (Admin → Integrations check). */
export async function checkMailboxes(): Promise<Record<EmailSender, "ok" | "no password" | string>> {
  const out = {} as Record<EmailSender, "ok" | "no password" | string>;
  for (const kind of Object.keys(SENDERS) as EmailSender[]) {
    if (!process.env[SENDERS[kind].passEnv]) {
      out[kind] = "no password";
      continue;
    }
    try {
      await transportFor(kind).verify();
      out[kind] = "ok";
    } catch (e) {
      out[kind] = e instanceof Error ? e.message : "failed";
    }
  }
  return out;
}
