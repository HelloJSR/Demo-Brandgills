"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { isStudioDemo } from "@/lib/demo/guard";
import { sendEmail } from "@/lib/email";
import { getEmailSettings, senderOf } from "@/lib/email-suite/data";
import { isMarketingEmailLive, renderDesigned, renderEmail, sendingStatus } from "@/lib/email-suite/dispatch";
import { marketingFromAddress, resendBatch, resendConnected } from "@/lib/email-suite/resend";
import { fillEmail, isValidEmail, normalizeEmail } from "@/lib/email-suite/types";
import { saveEmailCampaign, type EmailActionState } from "@/lib/actions/email-suite";

// AI Content Studio → Emails: send a template to customers, or a test copy to yourself.
// The send itself is an Email Marketing campaign, so it shows under Campaigns with its counts.

export interface TemplateAudience {
  total: number;
  tags: { tag: string; count: number }[];
  /** Where a test goes by default: the signed-in account's email. */
  testEmail: string;
  live: boolean;
  remainingToday: number;
  suspended: boolean;
}

async function brand() {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Sending email is for brand accounts." as const };
  return { profile, supabase: await createClient(), brandName: profile.business_name || profile.full_name || "your brand" };
}

/** Who a template can go to: all subscribed customers, and how many carry each tag. */
export async function getTemplateAudience(): Promise<TemplateAudience | { error: string }> {
  const b = await brand();
  if ("error" in b) return { error: b.error ?? "Sending email is for brand accounts." };
  const counts = new Map<string, number>();
  let total = 0;
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await b.supabase.from("email_contacts").select("tags").eq("brand_id", b.profile.id).eq("subscribed", true).range(from, from + 999);
    if (error) return { error: "Customers need the Email Marketing database update (migration 0068) first." };
    for (const r of (data ?? []) as { tags: string[] | null }[]) {
      total++;
      for (const t of r.tags ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    if ((data?.length ?? 0) < 1000) break;
  }
  const status = await sendingStatus(b.profile.id);
  // The local demo database client has no auth.
  const testEmail = b.supabase.auth ? ((await b.supabase.auth.getUser()).data.user?.email ?? "") : "";
  return {
    total,
    tags: [...counts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)),
    testEmail,
    live: isMarketingEmailLive(),
    remainingToday: status.remaining,
    suspended: status.suspended,
  };
}

/** Sends the template to everyone subscribed, or to customers with any of these tags. */
export async function sendTemplateToCustomers(templateId: string, tags: string[] | null): Promise<EmailActionState> {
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
    audience: tags?.length ? { all: false, tags } : { all: true },
    send: true,
  });
}

/** A copy of the template to one address, marked [Test]. Not saved as a campaign; doesn't count to the daily limit. */
export async function sendTemplateTest(templateId: string, to: string): Promise<EmailActionState> {
  if (await isStudioDemo()) return { error: "Sending is turned off in the demo." };
  const b = await brand();
  if ("error" in b) return { error: b.error };
  const email = normalizeEmail(String(to ?? ""));
  if (!isValidEmail(email)) return { error: "Enter a valid email address." };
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
    const res = await resendBatch([{ from: `${fromName} <${marketingFromAddress()}>`, to: [email], subject, text, html, ...(settings.reply_to ? { reply_to: settings.reply_to } : {}) }]);
    if ("error" in res) return { error: `Couldn't send the test: ${res.error}` };
  } else {
    const res = await sendEmail(email, subject, text, html, { sender: "marketing", fromName, replyTo: settings.reply_to ?? undefined });
    if (res.error) return { error: `Couldn't send the test: ${res.error}` };
  }
  return { success: `Test sent to ${email}.` };
}
