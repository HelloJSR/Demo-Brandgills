"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole, getActor } from "@/lib/workspace";
import { gateActionFeature } from "@/lib/features";
import { checkPlanLimit } from "@/lib/plan-limits";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { getNetwork } from "@/lib/marketing-audience";
import { getEmailSettings, senderOf } from "@/lib/email-suite/data";
import { isMarketingEmailLive, sendQueued, type OutgoingRow, type SendOutcome } from "@/lib/email-suite/dispatch";
import { isStudioDemo } from "@/lib/demo/guard";
import { fillEmail, isValidEmail, normalizeEmail, type EmailAudience, type EmailTrigger } from "@/lib/email-suite/types";

export type EmailActionState = { error?: string; success?: string; id?: string; /** Set when a campaign was saved but could not be sent. */ status?: "failed" } | undefined;

const BASE = "/brand/marketing/email";
/** Emails handed to the provider in one request: keeps a server action well inside its time limit. */
const BATCH = 400;

// The brand being worked in, the signed-in person, and a write-capable role.
async function ctx() {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Email marketing is for brand accounts." as const };
  const role = await currentWorkspaceRole();
  if (role === "viewer") return { error: "Your role can view Email Marketing but not change it. Ask a workspace admin for editor access." as const };
  const actor = await getActor();
  const brandName = profile.business_name || profile.full_name || "your brand";
  return { profile, brandName, personId: actor?.id ?? profile.id, supabase: await createClient() };
}
type Ctx = Exclude<Awaited<ReturnType<typeof ctx>>, { error: string }>;

const text = (v: unknown, max = 2000) => String(v ?? "").trim().slice(0, max);
const refresh = () => revalidatePath(BASE, "layout");
const plural = (n: number, w: string) => `${n.toLocaleString("en-IN")} ${w}${n === 1 ? "" : "s"}`;

const cleanTag = (t: string) => t.trim().replace(/\s+/g, " ").slice(0, 30);
function tagsOf(list: unknown): string[] {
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
const idList = (ids: unknown) => (Array.isArray(ids) ? ids.map((x) => String(x)).slice(0, 5000) : []);

async function sender(c: Ctx) {
  return senderOf(await getEmailSettings(c.profile.id), c.brandName);
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function saveEmailSettings(_prev: EmailActionState, fd: FormData): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const senderName = text(fd.get("sender_name"), 60);
  if (senderName.length < 2) return { error: "Enter the name people should see as the sender." };
  const replyTo = normalizeEmail(text(fd.get("reply_to"), 200));
  if (replyTo && !isValidEmail(replyTo)) return { error: "That reply-to address doesn't look right." };
  const { error } = await c.supabase.from("email_settings").upsert(
    {
      brand_id: c.profile.id,
      sender_name: senderName,
      reply_to: replyTo || null,
      signature: text(fd.get("signature"), 400) || null,
      footer: text(fd.get("footer"), 300) || null,
      paused: fd.get("paused") === "on",
      updated_at: new Date().toISOString(),
    },
    { onConflict: "brand_id" },
  );
  if (error) return { error: error.message };
  refresh();
  return { success: "Settings saved." };
}

// ---------------------------------------------------------------------------
// Automations (run right when a contact is added or tagged)
// ---------------------------------------------------------------------------

interface PersonLite {
  id: string;
  name: string | null;
  email: string;
}

/** Queues and sends the active automations for `trigger` to these (subscribed) people. */
async function runAutomations(c: Ctx, trigger: EmailTrigger, people: PersonLite[], tag?: string): Promise<void> {
  if (!people.length) return;
  // The local AI Studio demo (/zz-ai-studio, dev only) never sends email.
  if (await isStudioDemo()) return;
  const { data } = await c.supabase.from("email_automations").select("id, tag, subject, body").eq("brand_id", c.profile.id).eq("trigger", trigger).eq("active", true);
  const autos = ((data ?? []) as { id: string; tag: string | null; subject: string; body: string }[]).filter((a) => trigger === "contact_added" || (!!tag && a.tag?.toLowerCase() === tag.toLowerCase()));
  if (!autos.length) return;

  const settings = await sender(c);
  const batch = people.slice(0, 200);
  for (const a of autos) {
    const rows = batch.map((p) => ({
      brand_id: c.profile.id,
      contact_id: p.id,
      campaign_id: null,
      automation_id: a.id,
      direction: "out",
      kind: "automation",
      to_email: p.email,
      to_name: p.name,
      subject: fillEmail(a.subject, { name: p.name, brandName: c.brandName }).slice(0, 200),
      body: fillEmail(a.body, { name: p.name, brandName: c.brandName }),
      status: "queued",
      sent_by: c.personId,
    }));
    const { data: inserted } = await c.supabase.from("email_messages").insert(rows).select("id, contact_id, kind, to_email, to_name, subject, body");
    if (!inserted?.length) continue;
    const { sent } = await sendQueued(c.supabase, inserted as OutgoingRow[], settings, c.brandName, { brandId: c.profile.id });
    if (sent) {
      const { data: cur } = await c.supabase.from("email_automations").select("sent_count").eq("id", a.id).maybeSingle();
      await c.supabase.from("email_automations").update({ sent_count: (cur?.sent_count ?? 0) + sent }).eq("id", a.id);
    }
  }
}

interface AutomationInput {
  id?: string;
  name: string;
  trigger: EmailTrigger;
  tag: string;
  subject: string;
  body: string;
}

export async function saveEmailAutomation(input: AutomationInput): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const name = text(input.name, 80);
  const trigger: EmailTrigger = input.trigger === "tag_added" ? "tag_added" : "contact_added";
  const tag = trigger === "tag_added" ? cleanTag(String(input.tag ?? "")) : "";
  const subject = text(input.subject, 200);
  const body = text(input.body, 5000);
  if (name.length < 2) return { error: "Give the automation a name." };
  if (trigger === "tag_added" && !tag) return { error: "Choose the tag that starts this automation." };
  if (!subject) return { error: "Add a subject line." };
  if (!body) return { error: "Write the email first." };
  const row = { name, trigger, tag: tag || null, subject, body };
  const { error } = input.id
    ? await c.supabase.from("email_automations").update(row).eq("id", String(input.id)).eq("brand_id", c.profile.id)
    : await c.supabase.from("email_automations").insert({ ...row, brand_id: c.profile.id, created_by: c.personId });
  if (error) return { error: error.message };
  refresh();
  return { success: input.id ? "Automation updated." : "Automation created and switched on." };
}

export async function toggleEmailAutomation(id: string, active: boolean): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { error } = await c.supabase.from("email_automations").update({ active: !!active }).eq("id", String(id)).eq("brand_id", c.profile.id);
  if (error) return { error: error.message };
  refresh();
  return { success: active ? "Automation switched on." : "Automation paused." };
}

export async function deleteEmailAutomation(id: string): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { error } = await c.supabase.from("email_automations").delete().eq("id", String(id)).eq("brand_id", c.profile.id);
  if (error) return { error: error.message };
  refresh();
  return { success: "Automation deleted." };
}

// ---------------------------------------------------------------------------
// Audience
// ---------------------------------------------------------------------------

export async function addEmailContact(input: { name: string; email: string; tags: string[] }): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const email = normalizeEmail(String(input.email ?? ""));
  if (!isValidEmail(email)) return { error: "Enter a valid email address." };
  const tags = tagsOf(input.tags);
  const { data, error } = await c.supabase
    .from("email_contacts")
    .insert({ brand_id: c.profile.id, name: text(input.name, 80) || null, email, tags, source: "manual", created_by: c.personId })
    .select("id, name, email")
    .single();
  if (error) return { error: /duplicate|unique/i.test(error.message) ? "That email is already in your audience." : error.message };
  await runAutomations(c, "contact_added", [data as PersonLite]);
  for (const t of tags) await runAutomations(c, "tag_added", [data as PersonLite], t);
  refresh();
  return { success: "Contact added." };
}

interface BulkRow {
  name?: string;
  email: string;
}

async function insertContacts(c: Ctx, rows: BulkRow[], tags: string[], source: "import" | "creator"): Promise<{ added: PersonLite[]; skipped: number; invalid: number }> {
  const seen = new Set<string>();
  const valid: { name: string | null; email: string }[] = [];
  let invalid = 0;
  for (const r of rows.slice(0, 5000)) {
    const email = normalizeEmail(String(r.email ?? ""));
    if (!isValidEmail(email)) {
      invalid++;
      continue;
    }
    if (seen.has(email)) continue;
    seen.add(email);
    valid.push({ name: text(r.name, 80) || null, email });
  }
  // Skip the ones already saved, in chunks so the query string stays short.
  const existing = new Set<string>();
  const emails = valid.map((v) => v.email);
  for (let i = 0; i < emails.length; i += 200) {
    const { data } = await c.supabase.from("email_contacts").select("email").eq("brand_id", c.profile.id).in("email", emails.slice(i, i + 200));
    for (const r of (data ?? []) as { email: string }[]) existing.add(r.email);
  }
  const fresh = valid.filter((v) => !existing.has(v.email));
  const added: PersonLite[] = [];
  for (let i = 0; i < fresh.length; i += 500) {
    const chunk = fresh.slice(i, i + 500).map((v) => ({ brand_id: c.profile.id, name: v.name, email: v.email, tags, source, created_by: c.personId }));
    const { data } = await c.supabase.from("email_contacts").insert(chunk).select("id, name, email");
    added.push(...((data ?? []) as PersonLite[]));
  }
  return { added, skipped: valid.length - fresh.length, invalid };
}

export async function bulkAddEmailContacts(input: { rows: BulkRow[]; tags: string[] }): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const rows = Array.isArray(input.rows) ? input.rows : [];
  if (!rows.length) return { error: "Add at least one email address." };
  const tags = tagsOf(input.tags);
  const { added, skipped, invalid } = await insertContacts(c, rows, tags, "import");
  await runAutomations(c, "contact_added", added);
  for (const t of tags) await runAutomations(c, "tag_added", added, t);
  refresh();
  if (!added.length && !skipped && invalid) return { error: "None of those look like email addresses." };
  const extra = [skipped ? `${skipped.toLocaleString("en-IN")} already saved` : "", invalid ? `${plural(invalid, "line")} had no valid email` : ""].filter(Boolean);
  return { success: `Added ${plural(added.length, "contact")}${extra.length ? `. ${extra.join(", ")}.` : "."}` };
}

/** Creators the brand has unlocked become contacts (tagged "creator"), so campaigns can reach its network too. */
export async function importCreatorsAsContacts(): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  if (await isStudioDemo()) {
    // Demo: three sample creators from the brand's "network" (no real people).
    const sample = [
      { name: "Mumbai Coffee Diaries", email: "coffeediaries@example.com" },
      { name: "Bandra Brunch Club", email: "brunchclub@example.com" },
      { name: "Work From Café", email: "workfromcafe@example.com" },
    ];
    const { added, skipped } = await insertContacts(c, sample, ["creator"], "creator");
    refresh();
    return { success: `Imported ${plural(added.length, "creator")} from your network${skipped ? ` (${skipped} already saved)` : ""}.` };
  }
  const network = await getNetwork(c.profile.id);
  if (!network.length) return { error: "You haven't unlocked any creators yet. Unlock creators in Find Creators first." };
  const ids = network.map((n) => n.id).slice(0, 500);
  const [profiles, admin] = [await getPublicProfilesByIds(ids), createAdminClient()];
  const rows: BulkRow[] = [];
  for (let i = 0; i < ids.length; i += 10) {
    await Promise.all(
      ids.slice(i, i + 10).map(async (id) => {
        const { data } = await admin.auth.admin.getUserById(id);
        const email = data?.user?.email;
        if (email) rows.push({ name: profiles.get(id)?.full_name ?? "", email });
      }),
    );
  }
  if (!rows.length) return { error: "None of your unlocked creators has an email address on file." };
  const { added, skipped } = await insertContacts(c, rows, ["creator"], "creator");
  await runAutomations(c, "contact_added", added);
  refresh();
  return { success: `Imported ${plural(added.length, "creator")} from your network${skipped ? ` (${skipped.toLocaleString("en-IN")} already saved)` : ""}.` };
}

export async function updateEmailContact(id: string, input: { name: string; tags: string[] }): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { error } = await c.supabase.from("email_contacts").update({ name: text(input.name, 80) || null, tags: tagsOf(input.tags) }).eq("id", String(id)).eq("brand_id", c.profile.id);
  if (error) return { error: error.message };
  refresh();
  return { success: "Contact updated." };
}

export async function addTagToEmailContacts(ids: string[], tag: string): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const clean = cleanTag(tag);
  if (!clean) return { error: "Type a tag first." };
  const list = idList(ids);
  if (!list.length) return { error: "Select at least one contact." };
  const fresh: (PersonLite & { subscribed: boolean })[] = [];
  for (let i = 0; i < list.length; i += 200) {
    const { data } = await c.supabase.from("email_contacts").select("id, name, email, tags, subscribed").eq("brand_id", c.profile.id).in("id", list.slice(i, i + 200));
    for (const row of (data ?? []) as { id: string; name: string | null; email: string; tags: string[] | null; subscribed: boolean }[]) {
      const tags = row.tags ?? [];
      if (tags.some((t) => t.toLowerCase() === clean.toLowerCase())) continue;
      const { error } = await c.supabase.from("email_contacts").update({ tags: tagsOf([...tags, clean]) }).eq("id", row.id);
      if (!error) fresh.push(row);
    }
  }
  await runAutomations(c, "tag_added", fresh.filter((p) => p.subscribed), clean);
  refresh();
  return { success: fresh.length ? `Tagged ${plural(fresh.length, "contact")} “${clean}”.` : "They all have that tag already." };
}

export async function setEmailSubscribed(ids: string[], subscribed: boolean): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const list = idList(ids);
  if (!list.length) return { error: "Select at least one contact." };
  for (let i = 0; i < list.length; i += 200) {
    const { error } = await c.supabase
      .from("email_contacts")
      .update({ subscribed: !!subscribed, unsubscribed_at: subscribed ? null : new Date().toISOString() })
      .eq("brand_id", c.profile.id)
      .in("id", list.slice(i, i + 200));
    if (error) return { error: error.message };
  }
  refresh();
  return { success: subscribed ? `${plural(list.length, "contact")} can receive campaigns again.` : `${plural(list.length, "contact")} unsubscribed. Campaigns skip them.` };
}

export async function deleteEmailContacts(ids: string[]): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const list = idList(ids);
  if (!list.length) return { error: "Select at least one contact." };
  for (let i = 0; i < list.length; i += 200) {
    const { error } = await c.supabase.from("email_contacts").delete().eq("brand_id", c.profile.id).in("id", list.slice(i, i + 200));
    if (error) return { error: error.message };
  }
  refresh();
  return { success: `Deleted ${plural(list.length, "contact")}.` };
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

export async function saveEmailTemplate(input: { id?: string; name: string; subject: string; body: string }): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const name = text(input.name, 80);
  const subject = text(input.subject, 200);
  const body = text(input.body, 5000);
  if (name.length < 2) return { error: "Give the template a name." };
  if (!subject) return { error: "Add a subject line." };
  if (!body) return { error: "Write the email first." };
  const row = { name, subject, body, updated_at: new Date().toISOString() };
  const { error } = input.id
    ? await c.supabase.from("email_templates").update(row).eq("id", String(input.id)).eq("brand_id", c.profile.id)
    : await c.supabase.from("email_templates").insert({ ...row, brand_id: c.profile.id, created_by: c.personId });
  if (error) return { error: /duplicate|unique/i.test(error.message) ? "You already have a template with that name." : error.message };
  refresh();
  return { success: input.id ? "Template updated." : "Template saved." };
}

export async function deleteEmailTemplate(id: string): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { error } = await c.supabase.from("email_templates").delete().eq("id", String(id)).eq("brand_id", c.profile.id);
  if (error) return { error: error.message };
  refresh();
  return { success: "Template deleted." };
}

// ---------------------------------------------------------------------------
// Campaigns
// ---------------------------------------------------------------------------

function cleanAudience(a: EmailAudience | undefined): EmailAudience {
  const tags = tagsOf(a?.tags);
  return a?.all === false && tags.length ? { tags } : { all: true };
}

/** Subscribed contacts of an audience (emails of everyone who has not unsubscribed). */
async function audienceContacts(c: Ctx, audience: EmailAudience): Promise<{ id: string; name: string | null; email: string }[]> {
  const out: { id: string; name: string | null; email: string }[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    let q = c.supabase.from("email_contacts").select("id, name, email").eq("brand_id", c.profile.id).eq("subscribed", true);
    if (audience.tags?.length) q = q.overlaps("tags", audience.tags);
    const { data } = await q.order("created_at", { ascending: true }).range(from, from + 999);
    out.push(...((data ?? []) as { id: string; name: string | null; email: string }[]));
    if ((data?.length ?? 0) < 1000) break;
  }
  return out;
}

/** Re-reads a campaign's emails and settles its status and counts. */
async function settleCampaign(c: Ctx, campaignId: string) {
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

/** Saves the campaign's emails (one per subscribed contact) and sends what the provider allows right now. */
async function launch(c: Ctx, campaignId: string): Promise<EmailActionState> {
  const { data: campaign } = await c.supabase.from("email_campaigns").select("id, subject, body, audience, status").eq("id", campaignId).eq("brand_id", c.profile.id).maybeSingle();
  if (!campaign) return { error: "Campaign not found." };
  if (campaign.status !== "draft") return { error: "This campaign has already been sent." };

  const people = await audienceContacts(c, cleanAudience(campaign.audience as EmailAudience));
  if (!people.length) return { error: "No subscribed contacts match this audience yet. Add contacts under Audience first." };

  const cap = await checkPlanLimit(c.profile.id, "brand.marketing_email", people.length);
  if (!cap.ok) return { error: cap.error };
  // Charged once, when the campaign goes out.
  const gate = await gateActionFeature(c.profile.id, "brand.marketing_send");
  if (!gate.ok) return { error: gate.error };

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
  return pump(c, campaignId, people.length);
}

/** Sends one batch of a campaign's queued emails and reports where it stands. */
async function pump(c: Ctx, campaignId: string, total?: number): Promise<EmailActionState> {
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

interface CampaignInput {
  id?: string;
  name: string;
  subject: string;
  body: string;
  templateId: string | null;
  audience: EmailAudience;
  send: boolean;
}

export async function saveEmailCampaign(input: CampaignInput): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const name = text(input.name, 100);
  const subject = text(input.subject, 200);
  const body = text(input.body, 5000);
  if (name.length < 2) return { error: "Give the campaign a name." };
  if (!subject) return { error: "Add a subject line." };
  if (!body) return { error: "Write the email first." };
  const audience = cleanAudience(input.audience);
  if (input.audience?.all === false && !audience.tags?.length) return { error: "Choose at least one tag, or send to all subscribers." };

  const templateId = input.templateId ? String(input.templateId) : null;
  // A template made in the email builder sends its designed HTML.
  let html: string | null = null;
  if (templateId) {
    const { data: t } = await c.supabase.from("email_templates").select("html").eq("id", templateId).eq("brand_id", c.profile.id).maybeSingle();
    html = ((t as { html?: string | null } | null)?.html ?? null) || null;
  }
  let row: Record<string, unknown> = { name, subject, body, audience, template_id: templateId, ...(html ? { html } : {}) };
  // Before migration 0117 campaigns have no html column: save the plain version.
  const noHtml = (e: { message: string } | null) => !!e && html !== null && /html/.test(e.message) && /(column|schema cache)/i.test(e.message);
  let id = input.id ? String(input.id) : "";
  if (id) {
    const { data: cur } = await c.supabase.from("email_campaigns").select("status").eq("id", id).eq("brand_id", c.profile.id).maybeSingle();
    if (!cur) return { error: "Campaign not found." };
    if (cur.status !== "draft") return { error: "Only a draft can be edited." };
    let { error } = await c.supabase.from("email_campaigns").update(row).eq("id", id);
    if (noHtml(error)) {
      row = { name, subject, body, audience, template_id: templateId };
      ({ error } = await c.supabase.from("email_campaigns").update(row).eq("id", id));
    }
    if (error) return { error: error.message };
  } else {
    let { data, error } = await c.supabase.from("email_campaigns").insert({ ...row, brand_id: c.profile.id, created_by: c.personId }).select("id").single();
    if (noHtml(error)) {
      row = { name, subject, body, audience, template_id: templateId };
      ({ data, error } = await c.supabase.from("email_campaigns").insert({ ...row, brand_id: c.profile.id, created_by: c.personId }).select("id").single());
    }
    if (error || !data) return { error: error?.message ?? "Couldn't save the campaign." };
    id = data.id as string;
  }
  if (!input.send) {
    refresh();
    return { success: "Draft saved.", id };
  }
  const res = await launch(c, id);
  return { ...res, id };
}

/** Sends the next batch of a campaign that is still queued. */
export async function sendRemainingEmails(campaignId: string): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { data: campaign } = await c.supabase.from("email_campaigns").select("id, status").eq("id", String(campaignId)).eq("brand_id", c.profile.id).maybeSingle();
  if (!campaign) return { error: "Campaign not found." };
  if (campaign.status === "draft") return launch(c, campaign.id as string);
  if (campaign.status === "failed") {
    // "Try again": the emails that failed go back in the queue.
    await c.supabase.from("email_messages").update({ status: "queued", error: null }).eq("campaign_id", campaign.id).eq("status", "failed");
    await c.supabase.from("email_campaigns").update({ status: "queued" }).eq("id", campaign.id);
  } else if (campaign.status !== "queued") return { error: "Nothing is waiting to be sent in this campaign." };
  if (!isMarketingEmailLive()) return { error: "BrandGills' email provider isn't connected yet. The emails stay queued until it is." };
  return pump(c, campaign.id as string);
}

export async function cancelEmailCampaign(id: string): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { data: campaign } = await c.supabase.from("email_campaigns").select("id, status").eq("id", String(id)).eq("brand_id", c.profile.id).maybeSingle();
  if (!campaign || campaign.status !== "queued") return { error: "Only a queued campaign can be cancelled." };
  await c.supabase.from("email_messages").update({ status: "skipped", error: "Campaign cancelled" }).eq("campaign_id", campaign.id).eq("status", "queued");
  await c.supabase.from("email_campaigns").update({ status: "cancelled" }).eq("id", campaign.id);
  refresh();
  return { success: "Campaign cancelled. Emails already sent can't be recalled." };
}

export async function deleteEmailCampaign(id: string): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { error } = await c.supabase.from("email_campaigns").delete().eq("id", String(id)).eq("brand_id", c.profile.id);
  if (error) return { error: error.message };
  refresh();
  return { success: "Campaign deleted." };
}

// ---------------------------------------------------------------------------
// Email Inbox: one-to-one emails
// ---------------------------------------------------------------------------

export async function sendDirectEmail(input: { email: string; name?: string | null; subject: string; body: string }): Promise<EmailActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const email = normalizeEmail(String(input.email ?? ""));
  if (!isValidEmail(email)) return { error: "Enter a valid email address." };
  const subject = text(input.subject, 200);
  const body = text(input.body, 5000);
  if (!subject) return { error: "Add a subject line." };
  if (!body) return { error: "Write your message first." };

  const { data: contact } = await c.supabase.from("email_contacts").select("id, name, subscribed").eq("brand_id", c.profile.id).eq("email", email).maybeSingle();
  if (contact && !contact.subscribed) return { error: "This person has unsubscribed. You can't email them from here." };
  const name = (contact?.name as string | null) ?? (text(input.name, 80) || null);
  const { data: row, error } = await c.supabase
    .from("email_messages")
    .insert({
      brand_id: c.profile.id,
      contact_id: contact?.id ?? null,
      direction: "out",
      kind: "direct",
      to_email: email,
      to_name: name,
      subject: fillEmail(subject, { name, brandName: c.brandName }),
      body: fillEmail(body, { name, brandName: c.brandName }),
      status: "queued",
      sent_by: c.personId,
    })
    .select("id, contact_id, kind, to_email, to_name, subject, body")
    .single();
  if (error || !row) return { error: error?.message ?? "Couldn't save the email." };
  const settings = await sender(c);
  const { sent, failed, heldFor } = await sendQueued(c.supabase, [row as OutgoingRow], settings, c.brandName, { brandId: c.profile.id });
  refresh();
  if (sent) return { success: "Email sent." };
  if (heldFor === "suspended") return { error: "Sending is on hold for your account (too many bounces or spam reports). Contact BrandGills support." };
  if (heldFor === "limit") return { error: "You've reached today's sending limit. The email is saved and goes out with your next send tomorrow." };
  if (failed) return { error: "The email provider rejected this email. It is saved in the thread: check the address and try again." };
  return { success: settings.paused ? "Saved, but Email is paused in Email Settings, so it hasn't gone out." : "Saved. It goes out as soon as BrandGills' email provider is connected." };
}
