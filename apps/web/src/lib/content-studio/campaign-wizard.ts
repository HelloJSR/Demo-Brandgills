import "server-only";
import { featureCost } from "@brandgills/shared";
import { createClient } from "@/lib/supabase/server";
import { getFeatureConfig } from "@/lib/features";
import { AI_MARKETING_LIVE } from "@/lib/ai-marketing";
import { isStudioDemo } from "@/lib/demo/guard";
import { getStudioEmails } from "@/lib/content-studio/emails";
import { sendingStatus } from "@/lib/email-suite/dispatch";
import { getWaAccount, getWaTemplates, waMissingMigration } from "@/lib/whatsapp/data";
import { whatsappConnected } from "@/lib/whatsapp/provider";
import type { CampaignPerson, CampaignWizardData } from "@/lib/content-studio/campaign-wizard-types";

// Read side of AI Content Studio → New campaign: one customer list made from the email list
// and the WhatsApp contacts (joined by mobile number), the templates of both, and the cost.

/** How many rows of each list the wizard reads. */
const MAX_ROWS = 20000;

type Db = Awaited<ReturnType<typeof createClient>>;
interface EmailRow { id: string; name: string | null; email: string; phone?: string | null; tags: string[] | null }
interface WaRow { id: string; name: string | null; phone: string; tags: string[] | null }

/** Digits only; a 10-digit Indian mobile gets its country code, the way WhatsApp numbers are kept. */
const phoneKey = (p: string | null | undefined) => {
  const d = String(p ?? "").replace(/\D/g, "");
  if (!d) return "";
  return d.length === 10 ? `91${d}` : d;
};

async function readAll<T>(page: (from: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<{ rows: T[]; error: boolean; more: boolean }> {
  const rows: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += 1000) {
    const { data, error } = await page(from);
    if (error) return { rows, error: true, more: false };
    const list = (data ?? []) as T[];
    rows.push(...list);
    if (list.length < 1000) return { rows, error: false, more: false };
  }
  return { rows, error: false, more: true };
}

/** Subscribed email contacts. Before migration 0105 the list has no phone column, so it is read without it. */
async function emailRows(db: Db, brandId: string) {
  const read = (cols: string) =>
    readAll<EmailRow>((from) => db.from("email_contacts").select(cols).eq("brand_id", brandId).eq("subscribed", true).order("created_at", { ascending: true }).range(from, from + 999));
  const withPhone = await read("id, name, email, phone, tags");
  return withPhone.error ? read("id, name, email, tags") : withPhone;
}

const addTags = (into: string[], more: string[] | null) => {
  const seen = new Set(into.map((t) => t.toLowerCase()));
  for (const t of more ?? []) {
    if (seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    into.push(t);
  }
  return into;
};

/** Everyone who can get email or WhatsApp; one person when their email row carries the WhatsApp number. */
function mergePeople(email: EmailRow[], wa: WaRow[]): CampaignPerson[] {
  const people: CampaignPerson[] = [];
  const byPhone = new Map<string, CampaignPerson>();
  for (const w of wa) {
    const p: CampaignPerson = { key: `w:${w.id}`, name: w.name?.trim() || "", email: null, emailId: null, phone: w.phone, waId: w.id, tags: addTags([], w.tags) };
    people.push(p);
    const k = phoneKey(w.phone);
    if (k && !byPhone.has(k)) byPhone.set(k, p);
  }
  for (const e of email) {
    const match = byPhone.get(phoneKey(e.phone));
    if (match && !match.emailId) {
      match.email = e.email;
      match.emailId = e.id;
      match.name ||= e.name?.trim() || "";
      addTags(match.tags, e.tags);
      continue;
    }
    people.push({ key: `e:${e.id}`, name: e.name?.trim() || "", email: e.email, emailId: e.id, phone: e.phone ?? null, waId: null, tags: addTags([], e.tags) });
  }
  return people.sort((a, b) => (a.name || a.email || a.phone || "").localeCompare(b.name || b.email || b.phone || ""));
}

export async function getCampaignWizardData(profile: { id: string; business_name?: string | null; full_name?: string | null; credits?: number | null }): Promise<CampaignWizardData> {
  const db = await createClient();
  const brandName = profile.business_name || profile.full_name || "Your brand";
  const demo = await isStudioDemo();
  const [studio, waMissing, account, cfg, status] = await Promise.all([
    getStudioEmails(profile.id, brandName),
    AI_MARKETING_LIVE ? waMissingMigration() : Promise.resolve(null),
    AI_MARKETING_LIVE ? getWaAccount(profile.id) : Promise.resolve(null),
    getFeatureConfig("brand.marketing_send", profile.id),
    demo ? Promise.resolve(null) : sendingStatus(profile.id),
  ]);
  const emailOk = studio.missing !== "0068";
  const waOk = AI_MARKETING_LIVE && !waMissing && account?.status === "active";

  const [email, wa, waTemplates] = await Promise.all([
    emailOk ? emailRows(db, profile.id) : Promise.resolve({ rows: [] as EmailRow[], error: false, more: false }),
    waOk
      ? readAll<WaRow>((from) => db.from("wa_contacts").select("id, name, phone, tags").eq("brand_id", profile.id).eq("opted_in", true).order("created_at", { ascending: true }).range(from, from + 999))
      : Promise.resolve({ rows: [] as WaRow[], error: false, more: false }),
    waOk ? getWaTemplates(profile.id) : Promise.resolve([]),
  ]);

  const emailBlocked = !emailOk
    ? "Email needs its database update first (migration 0068)."
    : status?.suspended
      ? status.reason || "Email sending is paused for your account. Contact BrandGills support."
      : null;
  const whatsappBlocked = !AI_MARKETING_LIVE
    ? "WhatsApp campaigns are coming soon."
    : waMissing
      ? `WhatsApp needs its database update first (migration ${waMissing}).`
      : !account
        ? "Switch WhatsApp on first, under Messaging."
        : account.status !== "active"
          ? "WhatsApp is paused. Resume it in Messaging settings."
          : null;

  // The local demo client has no sign-in.
  const testEmail = db.auth ? ((await db.auth.getUser()).data.user?.email ?? "") : "";

  return {
    brandName,
    people: mergePeople(email.rows, wa.rows),
    truncated: email.more || wa.more,
    emailTemplates: studio.templates,
    waTemplates: waTemplates.filter((t) => t.status === "approved"),
    emailBlocked,
    whatsappBlocked,
    cost: featureCost(cfg),
    balance: Number(profile.credits ?? 0),
    emailRemainingToday: status ? status.remaining : null,
    testEmail,
    whatsappTestMode: !whatsappConnected(),
  };
}
