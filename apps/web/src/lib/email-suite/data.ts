import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SenderSettings } from "@/lib/email-suite/dispatch";
import type { EmailAudience, EmailAutomation, EmailCampaign, EmailCampaignStatus, EmailContact, EmailMessage, EmailSettings, EmailTemplate } from "@/lib/email-suite/types";

// Read side of the Email Marketing suite. Everything goes through the signed-in
// session (RLS: the brand and its workspace team), except people's names.

export const getEmailSettings = cache(async (brandId: string): Promise<EmailSettings | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("email_settings").select("*").eq("brand_id", brandId).maybeSingle();
  return error || !data ? null : (data as EmailSettings);
});

/** The sender details to use: the saved ones, or sensible defaults before the brand has opened Email Settings. */
export function senderOf(settings: EmailSettings | null, brandName: string): SenderSettings {
  return { sender_name: settings?.sender_name || brandName, reply_to: settings?.reply_to ?? null, signature: settings?.signature ?? null, footer: settings?.footer ?? null, paused: settings?.paused ?? false };
}

/** True while migration 0068 has not been run. A real read, not a HEAD count: a missing table on HEAD looks like "no rows". */
export const emailMissingMigration = cache(async (): Promise<boolean> => {
  const supabase = await createClient();
  const { error } = await supabase.from("email_messages").select("id").limit(1);
  return !!error;
});

async function peopleNames(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const { data } = await createAdminClient().from("profiles").select("id, full_name, business_name, username").in("id", ids);
  return new Map(((data ?? []) as { id: string; full_name: string | null; business_name: string | null; username: string | null }[]).map((p) => [p.id, p.full_name || p.business_name || p.username || "Team member"]));
}
const uniq = (list: (string | null | undefined)[]) => Array.from(new Set(list.filter((x): x is string => !!x)));

export async function getEmailContacts(brandId: string): Promise<EmailContact[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("email_contacts")
    .select("id, name, email, tags, subscribed, unsubscribed_at, source, created_by, created_at")
    .eq("brand_id", brandId)
    .order("created_at", { ascending: false })
    .limit(10000);
  const rows = (data ?? []) as (Omit<EmailContact, "addedBy"> & { created_by: string | null })[];
  const names = await peopleNames(uniq(rows.map((r) => r.created_by)));
  return rows.map(({ created_by, ...r }) => ({ ...r, tags: r.tags ?? [], addedBy: created_by ? (names.get(created_by) ?? null) : null }));
}

export async function getEmailTemplates(brandId: string): Promise<EmailTemplate[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("email_templates").select("id, name, subject, body, created_at, updated_at").eq("brand_id", brandId).order("created_at", { ascending: false });
  return (data ?? []) as EmailTemplate[];
}

export async function getEmailAutomations(brandId: string): Promise<EmailAutomation[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("email_automations").select("id, name, trigger, tag, subject, body, active, sent_count, created_at").eq("brand_id", brandId).order("created_at", { ascending: false });
  return (data ?? []) as EmailAutomation[];
}

const CAMPAIGN_COLUMNS = "id, name, subject, body, template_id, audience, status, sent_at, total, sent_count, failed_count, created_by, created_at";
type CampaignRow = Omit<EmailCampaign, "createdByName"> & { created_by: string | null };

async function withNames(rows: CampaignRow[]): Promise<EmailCampaign[]> {
  const names = await peopleNames(uniq(rows.map((r) => r.created_by)));
  return rows.map(({ created_by, ...c }) => ({ ...c, audience: (c.audience ?? { all: true }) as EmailAudience, createdByName: created_by ? (names.get(created_by) ?? null) : null }));
}

export async function getEmailCampaigns(brandId: string): Promise<EmailCampaign[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("email_campaigns").select(CAMPAIGN_COLUMNS).eq("brand_id", brandId).order("created_at", { ascending: false }).limit(300);
  return withNames((data ?? []) as CampaignRow[]);
}

export async function getEmailCampaign(brandId: string, id: string): Promise<{ campaign: EmailCampaign; messages: EmailMessage[] } | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("email_campaigns").select(CAMPAIGN_COLUMNS).eq("brand_id", brandId).eq("id", id).maybeSingle();
  if (!data) return null;
  const [campaign] = await withNames([data as CampaignRow]);
  const { data: messages } = await supabase
    .from("email_messages")
    .select("id, contact_id, campaign_id, automation_id, direction, kind, to_email, to_name, subject, body, status, error, created_at")
    .eq("brand_id", brandId)
    .eq("campaign_id", id)
    .order("created_at", { ascending: true })
    .limit(2000);
  return { campaign, messages: (messages ?? []) as EmailMessage[] };
}

/** Latest emails first: the Email Inbox groups them by person. */
export async function getEmailMessages(brandId: string, limit = 1500): Promise<EmailMessage[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("email_messages")
    .select("id, contact_id, campaign_id, automation_id, direction, kind, to_email, to_name, subject, body, status, error, created_at")
    .eq("brand_id", brandId)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as EmailMessage[];
}

export interface EmailOverview {
  campaigns: number;
  statusCounts: Record<EmailCampaignStatus, number>;
  sent: number;
  queued: number;
  failed: number;
  contacts: number;
  subscribed: number;
  unsubscribed: number;
  templates: number;
  automations: number;
  automationsActive: number;
}

export async function getEmailOverview(brandId: string): Promise<EmailOverview> {
  const supabase = await createClient();
  const base = (table: string) => supabase.from(table).select("id", { count: "exact", head: true }).eq("brand_id", brandId);
  const head = async (table: string, filter?: (q: ReturnType<typeof base>) => ReturnType<typeof base>) => {
    const { count } = await (filter ? filter(base(table)) : base(table));
    return count ?? 0;
  };
  const [campaigns, sent, queued, failed, contacts, subscribed, templates, automations, automationsActive, { data: statuses }] = await Promise.all([
    head("email_campaigns"),
    head("email_messages", (q) => q.eq("direction", "out").eq("status", "sent")),
    head("email_messages", (q) => q.eq("direction", "out").eq("status", "queued")),
    head("email_messages", (q) => q.eq("direction", "out").eq("status", "failed")),
    head("email_contacts"),
    head("email_contacts", (q) => q.eq("subscribed", true)),
    head("email_templates"),
    head("email_automations"),
    head("email_automations", (q) => q.eq("active", true)),
    supabase.from("email_campaigns").select("status").eq("brand_id", brandId).limit(1000),
  ]);
  const statusCounts: Record<EmailCampaignStatus, number> = { draft: 0, scheduled: 0, queued: 0, sent: 0, failed: 0, cancelled: 0 };
  for (const r of (statuses ?? []) as { status: EmailCampaignStatus }[]) statusCounts[r.status]++;
  return { campaigns, statusCounts, sent, queued, failed, contacts, subscribed, unsubscribed: contacts - subscribed, templates, automations, automationsActive };
}
