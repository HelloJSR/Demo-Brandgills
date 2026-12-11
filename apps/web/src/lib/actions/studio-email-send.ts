"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { isStudioDemo } from "@/lib/demo/guard";
import { sendEmail } from "@/lib/email";
import { getEmailSettings, senderOf } from "@/lib/email-suite/data";
import { isMarketingEmailLive, renderDesigned, renderEmail, sendingStatus } from "@/lib/email-suite/dispatch";
import { marketingFromAddress, resendBatch, resendConnected } from "@/lib/email-suite/resend";
import { audienceLabel, fillEmail, isValidEmail, normalizeEmail, type EmailAudience } from "@/lib/email-suite/types";
import { bulkAddEmailContacts, saveEmailCampaign, type EmailActionState } from "@/lib/actions/email-suite";

// AI Content Studio → Emails: send a template to customers, or a test copy to yourself.
// The send itself is an Email Marketing campaign, so it shows under Campaigns with its counts.

export interface AudiencePerson {
  id: string;
  name: string | null;
  email: string;
  tags: string[];
}

export interface TemplateAudience {
  total: number;
  /** Subscribed customers (the first 5,000), for choosing people and exact counts. */
  people: AudiencePerson[];
  tags: { tag: string; count: number }[];
  /** Customers who unsubscribed: never emailed, shown for the record. */
  unsubscribed: number;
  /** Where a test goes by default: the signed-in account's email. */
  testEmail: string;
  live: boolean;
  remainingToday: number;
  dailyLimit: number;
  suspended: boolean;
  suspendedReason: string | null;
  senderName: string;
  replyTo: string | null;
  fromAddress: string;
  /** Email Settings has no postal address / company footer yet. */
  missingFooter: boolean;
  template: { subject: string; preview: string; designed: boolean } | null;
}

const PEOPLE_MAX = 5000;

async function brand() {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Sending email is for brand accounts." as const };
  return { profile, supabase: await createClient(), brandName: profile.business_name || profile.full_name || "your brand" };
}

/** Everything the Send window needs: subscribed customers and their tags, the sender, today's limit, a preview. */
export async function getTemplateAudience(templateId?: string): Promise<TemplateAudience | { error: string }> {
  const b = await brand();
  if ("error" in b) return { error: b.error ?? "Sending email is for brand accounts." };
  const counts = new Map<string, number>();
  const people: AudiencePerson[] = [];
  let total = 0;
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await b.supabase.from("email_contacts").select("id, name, email, tags").eq("brand_id", b.profile.id).eq("subscribed", true).order("created_at", { ascending: false }).range(from, from + 999);
    if (error) return { error: "Customers need the Email Marketing database update (migration 0068) first." };
    for (const r of (data ?? []) as { id: string; name: string | null; email: string; tags: string[] | null }[]) {
      total++;
      const tags = r.tags ?? [];
      for (const t of tags) counts.set(t, (counts.get(t) ?? 0) + 1);
      if (people.length < PEOPLE_MAX) people.push({ id: r.id, name: r.name, email: r.email, tags });
    }
    if ((data?.length ?? 0) < 1000) break;
  }
  const [{ count: unsubscribed }, status, settings, tpl] = await Promise.all([
    b.supabase.from("email_contacts").select("id", { count: "exact", head: true }).eq("brand_id", b.profile.id).eq("subscribed", false),
    sendingStatus(b.profile.id),
    getEmailSettings(b.profile.id),
    templateId ? b.supabase.from("email_templates").select("subject, body, html").eq("id", String(templateId)).eq("brand_id", b.profile.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const sender = senderOf(settings, b.brandName);
  // The local demo database client has no auth.
  const testEmail = b.supabase.auth ? ((await b.supabase.auth.getUser()).data.user?.email ?? "") : "";
  const t = tpl.data as { subject: string; body: string; html?: string | null } | null;
  return {
    total,
    people,
    tags: [...counts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)),
    unsubscribed: unsubscribed ?? 0,
    testEmail,
    live: isMarketingEmailLive(),
    remainingToday: status.remaining,
    dailyLimit: status.limit,
    suspended: status.suspended,
    suspendedReason: status.reason,
    senderName: sender.sender_name || b.brandName,
    replyTo: sender.reply_to,
    fromAddress: resendConnected() ? marketingFromAddress() : "noreply@brandgills.ai",
    missingFooter: !sender.footer?.trim(),
    template: t ? { subject: fillEmail(String(t.subject), { name: "Aditi Sharma", brandName: b.brandName }), preview: fillEmail(String(t.body), { name: "Aditi Sharma", brandName: b.brandName }).replace(/\s+/g, " ").slice(0, 220), designed: Boolean(t.html) } : null,
  };
}

/**
 * Sends the template to everyone subscribed, customers with any of the tags, or chosen people; minus excluded tags.
 * With `scheduledAt` (ISO) it waits and goes out at that time instead.
 */
export async function sendTemplateToCustomers(templateId: string, audience: EmailAudience, scheduledAt?: string | null): Promise<EmailActionState> {
  if (await isStudioDemo()) return { error: "Sending is turned off in the demo." };
  const b = await brand();
  if ("error" in b) return { error: b.error };
  if ((await currentWorkspaceRole()) === "viewer") return { error: "Your role can't send emails. Ask a workspace admin for editor access." };
  const { data: t } = await b.supabase.from("email_templates").select("id, name, subject, body").eq("id", String(templateId)).eq("brand_id", b.profile.id).maybeSingle();
  if (!t) return { error: "That template no longer exists." };
  const when = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  return saveEmailCampaign({
    name: `${String(t.name).slice(0, 80)} · ${when}`,
    subject: String(t.subject),
    body: String(t.body),
    templateId: String(t.id),
    audience: audience?.ids?.length || audience?.tags?.length ? { ...audience, all: false } : { all: true, exclude: audience?.exclude ?? [] },
    send: true,
    scheduledAt: scheduledAt || null,
  });
}

/** A copy of the template to up to 5 addresses, marked [Test]. Not saved as a campaign; doesn't count to the daily limit. */
export async function sendTemplateTest(templateId: string, to: string | string[]): Promise<EmailActionState> {
  if (await isStudioDemo()) return { error: "Sending is turned off in the demo." };
  const b = await brand();
  if ("error" in b) return { error: b.error };
  const list = [...new Set((Array.isArray(to) ? to : [to]).map((x) => normalizeEmail(String(x ?? ""))).filter(Boolean))];
  if (!list.length) return { error: "Add an email address for the test." };
  if (list.length > 5) return { error: "Send a test to at most 5 addresses at a time." };
  const wrong = list.find((e) => !isValidEmail(e));
  if (wrong) return { error: `“${wrong}” isn't a valid email address.` };
  if (!isMarketingEmailLive()) return { error: "BrandGills' email provider isn't connected yet." };
  const { data: t } = await b.supabase.from("email_templates").select("subject, body, html").eq("id", String(templateId)).eq("brand_id", b.profile.id).maybeSingle();
  if (!t) return { error: "That template no longer exists." };
  const settings = senderOf(await getEmailSettings(b.profile.id), b.brandName);
  const sample = { name: "Aditi Sharma", brandName: b.brandName };
  const subject = `[Test] ${fillEmail(String(t.subject), sample)}`.slice(0, 200);
  const designed = (t as { html?: string | null }).html;
  const html = designed ? renderDesigned(designed, settings, b.brandName, null, sample.name).html : renderEmail(fillEmail(String(t.body), sample), settings, b.brandName, null).html;
  const text = renderEmail(fillEmail(String(t.body), sample), settings, b.brandName, null).text;
  const fromName = (settings.sender_name || b.brandName).replace(/["<>\r\n]/g, "").trim() || "BrandGills";

  if (resendConnected()) {
    const res = await resendBatch(list.map((email) => ({ from: `${fromName} <${marketingFromAddress()}>`, to: [email], subject, text, html, ...(settings.reply_to ? { reply_to: settings.reply_to } : {}) })));
    if ("error" in res) return { error: `Couldn't send the test: ${res.error}` };
  } else {
    for (const email of list) {
      const res = await sendEmail(email, subject, text, html, { sender: "marketing", fromName, replyTo: settings.reply_to ?? undefined });
      if (res.error) return { error: `Couldn't send the test to ${email}: ${res.error}` };
    }
  }
  return { success: list.length === 1 ? `Test sent to ${list[0]}.` : `Test sent to ${list.length} addresses.` };
}

// ---------------------------------------------------------------------------
// Bulk send: paste a list of addresses; they're saved as customers, then sent to.
// ---------------------------------------------------------------------------

export interface PastedRow {
  name?: string;
  email: string;
}

/** Saves pasted addresses as customers (tagged "Bulk · <date>"), then sends the template to the subscribed ones. */
export async function sendTemplateToList(templateId: string, rows: PastedRow[], consent: boolean, scheduledAt?: string | null): Promise<EmailActionState> {
  if (await isStudioDemo()) return { error: "Sending is turned off in the demo." };
  if (!consent) return { error: "Confirm that these people agreed to get emails from you." };
  const b = await brand();
  if ("error" in b) return { error: b.error };
  const list = (Array.isArray(rows) ? rows : []).slice(0, 5000);
  const emails = [...new Set(list.map((r) => normalizeEmail(String(r.email ?? ""))).filter(isValidEmail))];
  if (!emails.length) return { error: "None of those look like email addresses." };
  const when = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const added = await bulkAddEmailContacts({ rows: list, tags: [`Bulk · ${when}`] });
  if (added?.error) return { error: added.error };
  // Everyone on the list who is (still) subscribed, new or already saved.
  const ids: string[] = [];
  for (let i = 0; i < emails.length; i += 200) {
    const { data } = await b.supabase.from("email_contacts").select("id").eq("brand_id", b.profile.id).eq("subscribed", true).in("email", emails.slice(i, i + 200));
    ids.push(...((data ?? []) as { id: string }[]).map((r) => r.id));
  }
  if (!ids.length) return { error: "Everyone on this list has unsubscribed from your emails." };
  const skipped = emails.length - ids.length;
  const res = await sendTemplateToCustomers(templateId, { all: false, ids }, scheduledAt);
  if (res?.success && skipped) return { ...res, success: `${res.success} ${skipped.toLocaleString("en-IN")} unsubscribed ${skipped === 1 ? "address was" : "addresses were"} left out.` };
  return res;
}

// ---------------------------------------------------------------------------
// Sent history: every send of a template, and who each one went to.
// ---------------------------------------------------------------------------

export interface TemplateSend {
  id: string;
  name: string;
  status: string;
  createdAt: string;
  sentAt: string | null;
  total: number;
  sent: number;
  failed: number;
  audience: string;
}

export interface SendRecipient {
  email: string;
  name: string | null;
  status: string;
  error: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  openedAt: string | null;
  clickedAt: string | null;
  bouncedAt: string | null;
  complainedAt: string | null;
}

export async function getTemplateSends(templateId: string): Promise<TemplateSend[] | { error: string }> {
  const b = await brand();
  if ("error" in b) return { error: b.error ?? "Sending email is for brand accounts." };
  const { data, error } = await b.supabase
    .from("email_campaigns")
    .select("id, name, status, created_at, sent_at, total, sent_count, failed_count, audience")
    .eq("brand_id", b.profile.id)
    .eq("template_id", String(templateId))
    .neq("status", "draft")
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) return { error: "Couldn't load the send history." };
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    status: String(r.status),
    createdAt: String(r.created_at),
    sentAt: (r.sent_at as string | null) ?? null,
    total: Number(r.total ?? 0),
    sent: Number(r.sent_count ?? 0),
    failed: Number(r.failed_count ?? 0),
    audience: audienceLabel((r.audience ?? { all: true }) as EmailAudience),
  }));
}

export async function getSendRecipients(campaignId: string): Promise<SendRecipient[] | { error: string }> {
  const b = await brand();
  if ("error" in b) return { error: b.error ?? "Sending email is for brand accounts." };
  const full = "to_email, to_name, status, error, sent_at, delivered_at, opened_at, clicked_at, bounced_at, complained_at";
  let res: { data: unknown[] | null; error: unknown } = await b.supabase.from("email_messages").select(full).eq("brand_id", b.profile.id).eq("campaign_id", String(campaignId)).order("created_at", { ascending: true }).limit(2000);
  // Before migration 0117 there are no tracking columns.
  if (res.error) res = await b.supabase.from("email_messages").select("to_email, to_name, status, error").eq("brand_id", b.profile.id).eq("campaign_id", String(campaignId)).order("created_at", { ascending: true }).limit(2000);
  if (res.error) return { error: "Couldn't load the recipients." };
  return ((res.data ?? []) as Record<string, unknown>[]).map((r) => ({
    email: String(r.to_email),
    name: (r.to_name as string | null) ?? null,
    status: String(r.status),
    error: (r.error as string | null) ?? null,
    sentAt: (r.sent_at as string | null) ?? null,
    deliveredAt: (r.delivered_at as string | null) ?? null,
    openedAt: (r.opened_at as string | null) ?? null,
    clickedAt: (r.clicked_at as string | null) ?? null,
    bouncedAt: (r.bounced_at as string | null) ?? null,
    complainedAt: (r.complained_at as string | null) ?? null,
  }));
}
