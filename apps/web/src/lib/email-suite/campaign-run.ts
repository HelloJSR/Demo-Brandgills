import "server-only";
import { revalidatePath } from "next/cache";
import type { createClient } from "@/lib/supabase/server";
import { gateActionFeature } from "@/lib/features";
import { checkPlanLimit } from "@/lib/plan-limits";
import { senderOf } from "@/lib/email-suite/data";
import { isMarketingEmailLive, sendQueued, type OutgoingRow, type SendOutcome } from "@/lib/email-suite/dispatch";
import { fillEmail, type EmailAudience, type EmailSettings } from "@/lib/email-suite/types";
import type { EmailActionState } from "@/lib/actions/email-suite";

// Sending an email campaign: build one email per subscribed contact, then hand them to the
// provider batch by batch. Used by the Email Marketing actions (signed-in session) and by
// /api/cron/email for scheduled campaigns (service role). Not a server action: nothing here
// checks who is calling, so it must only be called after the caller has been checked.

type Db = Awaited<ReturnType<typeof createClient>>;

/** The brand a campaign belongs to and the database client to use for it. */
export interface RunCtx {
  profile: { id: string };
  brandName: string;
  personId: string;
  supabase: Db;
}

/** Emails handed to the provider in one request: keeps a server action well inside its time limit. */
const BATCH = 400;
const plural = (n: number, w: string) => `${n.toLocaleString("en-IN")} ${w}${n === 1 ? "" : "s"}`;
const refresh = () => {
  revalidatePath("/brand/marketing/email", "layout");
  revalidatePath("/brand/ai-studio", "layout");
  revalidatePath("/agency/ai-studio", "layout");
};

export const cleanTag = (t: string) => t.trim().replace(/\s+/g, " ").slice(0, 30);
export function tagsOf(list: unknown): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const t = cleanTag(String(raw));
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
  }
  return out.slice(0, 20);
}
export const idList = (ids: unknown) => (Array.isArray(ids) ? ids.map((x) => String(x)).slice(0, 5000) : []);

export function cleanAudience(a: EmailAudience | undefined): EmailAudience {
  const exclude = tagsOf(a?.exclude);
  const ids = [...new Set(idList(a?.ids).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))];
  const tags = tagsOf(a?.tags);
  const base: EmailAudience = a?.all === false && ids.length ? { ids } : a?.all === false && tags.length ? { tags } : { all: true };
  return exclude.length ? { ...base, exclude } : base;
}

/** Subscribed contacts of an audience (emails of everyone who has not unsubscribed). */
export async function audienceContacts(c: RunCtx, audience: EmailAudience): Promise<{ id: string; name: string | null; email: string }[]> {
  const out: { id: string; name: string | null; email: string; tags: string[] | null }[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    let q = c.supabase.from("email_contacts").select("id, name, email, tags").eq("brand_id", c.profile.id).eq("subscribed", true);
    if (audience.ids?.length) q = q.in("id", audience.ids.slice(from, from + 1000));
    else if (audience.tags?.length) q = q.overlaps("tags", audience.tags);
    const { data } = await (audience.ids?.length ? q : q.order("created_at", { ascending: true }).range(from, from + 999));
    out.push(...((data ?? []) as { id: string; name: string | null; email: string; tags: string[] | null }[]));
    if (audience.ids?.length ? from + 1000 >= audience.ids.length : (data?.length ?? 0) < 1000) break;
  }
  const skip = new Set((audience.exclude ?? []).map((t) => t.toLowerCase()));
  const kept = skip.size ? out.filter((p) => !(p.tags ?? []).some((t) => skip.has(t.toLowerCase()))) : out;
  return kept.map(({ id, name, email }) => ({ id, name, email }));
}

/** The brand's sender details, read with the caller's client (the cron has no signed-in session). */
async function sender(c: RunCtx) {
  const { data } = await c.supabase.from("email_settings").select("*").eq("brand_id", c.profile.id).maybeSingle();
  return senderOf((data as EmailSettings | null) ?? null, c.brandName);
}

/** Re-reads a campaign's emails and settles its status and counts. */
async function settleCampaign(c: RunCtx, campaignId: string) {
  const count = async (status: string) => {
    const { count: n } = await c.supabase.from("email_messages").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId).eq("status", status);
    return n ?? 0;
  };
  const [sent, failed, queued] = await Promise.all([count("sent"), count("failed"), count("queued")]);
  const status = queued > 0 ? "queued" : sent > 0 ? "sent" : "failed";
  await c.supabase
    .from("email_campaigns")
    .update({ status, sent_count: sent, failed_count: failed, ...(status !== "queued" ? { sent_at: new Date().toISOString() } : {}) })
    .eq("id", campaignId)
    .eq("brand_id", c.profile.id);
  return { sent, failed, queued };
}

/**
 * Checks the plan cap for this many emails and charges the send once, tagged to the campaign.
 * A scheduled campaign is charged when it is scheduled, so it goes out later without a second charge.
 */
export async function chargeCampaign(brandId: string, campaignId: string, people: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const cap = await checkPlanLimit(brandId, "brand.marketing_email", people);
  if (!cap.ok) return { ok: false, error: cap.error };
  const gate = await gateActionFeature(brandId, "brand.marketing_send", `email:${campaignId}`);
  return gate.ok ? { ok: true } : { ok: false, error: gate.error };
}

/**
 * Saves the campaign's emails (one per subscribed contact) and sends what the provider allows right now.
 * `prepaid`: a scheduled campaign, charged when it was scheduled.
 */
export async function launchCampaign(c: RunCtx, campaignId: string, opts: { prepaid?: boolean } = {}): Promise<EmailActionState> {
  const { data: campaign } = await c.supabase.from("email_campaigns").select("id, subject, body, audience, status").eq("id", campaignId).eq("brand_id", c.profile.id).maybeSingle();
  if (!campaign) return { error: "Campaign not found." };
  if (campaign.status !== "draft" && campaign.status !== "scheduled") return { error: "This campaign has already been sent." };

  const people = await audienceContacts(c, cleanAudience(campaign.audience as EmailAudience));
  if (!people.length) return { error: "No subscribed contacts match this audience yet. Add contacts under Audience first." };

  // Charged once, when the campaign goes out (or when it was scheduled).
  if (!opts.prepaid) {
    const paid = await chargeCampaign(c.profile.id, campaignId, people.length);
    if (!paid.ok) return { error: paid.error };
  }

  for (let i = 0; i < people.length; i += 500) {
    const rows = people.slice(i, i + 500).map((p) => ({
      brand_id: c.profile.id,
      contact_id: p.id,
      campaign_id: campaignId,
      automation_id: null,
      direction: "out",
      kind: "campaign",
      to_email: p.email,
      to_name: p.name,
      subject: fillEmail(String(campaign.subject), { name: p.name, brandName: c.brandName }).slice(0, 200),
      body: fillEmail(String(campaign.body), { name: p.name, brandName: c.brandName }),
      status: "queued",
      sent_by: c.personId,
    }));
    const { error } = await c.supabase.from("email_messages").insert(rows);
    if (error) {
      await c.supabase.from("email_messages").delete().eq("campaign_id", campaignId);
      return { error: error.message };
    }
  }
  await c.supabase.from("email_campaigns").update({ status: "queued", total: people.length }).eq("id", campaignId);
  return pumpCampaign(c, campaignId, people.length);
}

/** Sends one batch of a campaign's queued emails and reports where it stands. */
export async function pumpCampaign(c: RunCtx, campaignId: string, total?: number): Promise<EmailActionState> {
  const settings = await sender(c);
  const live = isMarketingEmailLive();
  let outcome: SendOutcome | null = null;
  if (live && !settings.paused) {
    const { data: camp } = await c.supabase.from("email_campaigns").select("html").eq("id", campaignId).maybeSingle();
    const { data } = await c.supabase.from("email_messages").select("id, contact_id, kind, to_email, to_name, subject, body").eq("campaign_id", campaignId).eq("status", "queued").order("created_at", { ascending: true }).limit(BATCH);
    outcome = await sendQueued(c.supabase, (data ?? []) as OutgoingRow[], settings, c.brandName, { brandId: c.profile.id, html: ((camp as { html?: string | null } | null)?.html ?? null) || null });
  }
  const { sent, failed, queued } = await settleCampaign(c, campaignId);
  refresh();
  const n = total ?? sent + failed + queued;
  if (queued === 0) {
    return sent > 0
      ? { success: `Sent to ${plural(sent, "contact")}${failed ? ` (${failed.toLocaleString("en-IN")} failed)` : ""}.`, id: campaignId }
      : { error: "Sending failed for every contact. Check the email provider settings, then try again from the campaign page.", id: campaignId, status: "failed" };
  }
  if (!live) return { success: `Queued for ${plural(n, "contact")}. The emails go out as soon as BrandGills' email provider is connected.`, id: campaignId };
  if (settings.paused) return { success: `Queued for ${plural(n, "contact")}. Email is paused in Email Settings, so nothing goes out until you switch it back on.`, id: campaignId };
  if (outcome?.heldFor === "suspended") return { error: "Sending is on hold for your account (too many bounces or spam reports). Contact BrandGills support to restore it. Your emails stay queued.", id: campaignId };
  if (outcome?.heldFor === "limit") return { success: `Sent ${sent.toLocaleString("en-IN")} of ${n.toLocaleString("en-IN")}. You've reached today's sending limit; press “Send remaining” tomorrow to send the rest.`, id: campaignId };
  return { success: `Sent ${sent.toLocaleString("en-IN")} of ${n.toLocaleString("en-IN")} so far. Open the campaign and press “Send remaining” to continue.`, id: campaignId };
}
