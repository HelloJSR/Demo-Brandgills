"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole, getActor } from "@/lib/workspace";
import { gateActionFeature } from "@/lib/features";
import { DIAL_CODES } from "@/lib/currency";
import { TEMPLATE_SEND_COLUMNS, deliverMedia, deliverTemplate, deliverText, ensureConversation, resendTemplateMessage, runCampaign, startRound, trackedLinkBase, type TemplateLite } from "@/lib/whatsapp/dispatch";
import { getWaCampaign } from "@/lib/whatsapp/data";
import { fetchTemplateStatuses, registerTemplate, removeTemplate, sendReaction, whatsappConnected, whatsappTemplatesConnected } from "@/lib/whatsapp/provider";
import {
  WA_DEFAULT_LABELS,
  dynamicButtons,
  headerNeedsValue,
  normalizePhone,
  replyWindowOpen,
  templateVariables,
  type WaButton,
  type WaConversationStatus,
  type WaHeaderType,
  type WaRecipient,
  type WaRound,
} from "@/lib/whatsapp/types";
import { setupPending } from "@/lib/setup-pending";
import { isStudioDemo } from "@/lib/demo/guard";

export type WaActionState = { error?: string; success?: string } | undefined;

const BASE = "/brand/marketing/whatsapp";

// The brand being worked in, the signed-in person, and a write-capable role.
async function ctx() {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "WhatsApp campaigns are for brand accounts." as const };
  const role = await currentWorkspaceRole();
  if (role === "viewer") return { error: "Your role can view WhatsApp but not change it. Ask a workspace admin for editor access." as const };
  const actor = await getActor();
  return { profile, personId: actor?.id ?? profile.id, supabase: await createClient() };
}
type Ctx = Exclude<Awaited<ReturnType<typeof ctx>>, { error: string }>;

const text = (fd: FormData, key: string, max = 2000) => String(fd.get(key) ?? "").trim().slice(0, max);
const cleanTag = (t: string) => t.trim().replace(/\s+/g, " ").slice(0, 30);
const tagsOf = (list: string[]) => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const t = cleanTag(raw);
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
  }
  return out.slice(0, 20);
};
const dialOf = (c: Ctx) => DIAL_CODES[c.profile.country ?? ""] ?? "";
const refresh = () => {
  revalidatePath(BASE, "layout");
  // The same campaigns also live in AI Content Studio → Messaging → Campaigns.
  revalidatePath("/brand/ai-studio/messaging", "layout");
};

async function activeAccount(c: Ctx) {
  const { data } = await c.supabase.from("wa_accounts").select("status, phone_number_id").eq("brand_id", c.profile.id).maybeSingle();
  return data as { status: string; phone_number_id: string | null } | null;
}

// ---------------------------------------------------------------------------
// Account
// ---------------------------------------------------------------------------

/** One step: no Meta account, no API setup — the brand sends through BrandGills' verified line. */
export async function activateWhatsApp(_prev: WaActionState, fd: FormData): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const displayName = text(fd, "display_name", 60);
  if (displayName.length < 2) return { error: "Enter the name customers should see." };
  if (fd.get("consent") !== "on") return { error: "Please confirm you'll only message people who agreed to hear from you." };
  const { error } = await c.supabase.from("wa_accounts").insert({
    brand_id: c.profile.id,
    display_name: displayName,
    business_category: text(fd, "business_category", 60) || null,
    about: text(fd, "about", 140) || null,
  });
  if (error && !/duplicate/i.test(error.message)) return { error: error.message };
  refresh();
  return { success: "WhatsApp is ready. Add contacts and create your first template." };
}

export async function saveWaSettings(_prev: WaActionState, fd: FormData): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const displayName = text(fd, "display_name", 60);
  if (displayName.length < 2) return { error: "Enter the name customers should see." };
  const keywords = Array.from(new Set(text(fd, "optout_keywords", 200).split(",").map((k) => k.trim().toUpperCase()).filter(Boolean))).slice(0, 10);
  const { error } = await c.supabase
    .from("wa_accounts")
    .update({
      display_name: displayName,
      about: text(fd, "about", 140) || null,
      business_category: text(fd, "business_category", 60) || null,
      optout_keywords: keywords.length ? keywords : ["STOP"],
      status: fd.get("paused") === "on" ? "paused" : "active",
      updated_at: new Date().toISOString(),
    })
    .eq("brand_id", c.profile.id);
  if (error) return { error: error.message };
  refresh();
  return { success: "Settings saved." };
}

/** Greeting (first message from a customer) and away (outside business hours) replies. */
export async function saveWaAutoReplies(input: {
  greetingEnabled: boolean;
  greeting: string;
  awayEnabled: boolean;
  away: string;
  days: number[];
  open: string;
  close: string;
  tz: string;
}): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  const greeting = String(input.greeting ?? "").trim().slice(0, 600);
  const away = String(input.away ?? "").trim().slice(0, 600);
  if (input.greetingEnabled && !greeting) return { error: "Write the greeting message, or switch it off." };
  if (input.awayEnabled) {
    if (!away) return { error: "Write the away message, or switch it off." };
    if (!time.test(input.open) || !time.test(input.close)) return { error: "Pick the opening and closing time." };
    if (input.close <= input.open) return { error: "Business hours must end after they start." };
    if (!input.days?.length) return { error: "Pick at least one working day." };
  }
  const days = Array.from(new Set((input.days ?? []).map(Number).filter((d) => d >= 0 && d <= 6))).sort();
  const { error } = await c.supabase
    .from("wa_accounts")
    .update({
      greeting_enabled: !!input.greetingEnabled,
      welcome_reply: greeting || null,
      away_enabled: !!input.awayEnabled,
      away_message: away || null,
      business_hours: time.test(input.open) && time.test(input.close) ? { days, open: input.open, close: input.close, tz: String(input.tz || "UTC").slice(0, 60) } : null,
      updated_at: new Date().toISOString(),
    })
    .eq("brand_id", c.profile.id);
  if (error) return { error: error.message };
  refresh();
  return { success: "Auto replies saved." };
}

export async function requestDedicatedNumber(_prev: WaActionState, fd: FormData): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const phone = normalizePhone(text(fd, "dedicated_phone", 30), dialOf(c));
  if (!phone) return { error: "Enter the number with its country code, e.g. +971 50 123 4567." };
  const { error } = await c.supabase.from("wa_accounts").update({ dedicated_phone: phone, dedicated_requested_at: new Date().toISOString() }).eq("brand_id", c.profile.id);
  if (error) return { error: error.message };
  revalidatePath(`${BASE}/settings`);
  return { success: "Request received. BrandGills will register this number on its verified account and confirm here." };
}

// ---------------------------------------------------------------------------
// Files (template samples, chat attachments)
// ---------------------------------------------------------------------------

const MEDIA_LIMITS: Record<string, { max: number; mimes: RegExp }> = {
  image: { max: 5 * 1024 * 1024, mimes: /^image\/(jpeg|png)$/ },
  video: { max: 16 * 1024 * 1024, mimes: /^video\/(mp4|3gpp)$/ },
  audio: { max: 16 * 1024 * 1024, mimes: /^audio\/(ogg|mpeg|mp4|aac|amr)/ },
  document: { max: 16 * 1024 * 1024, mimes: /^(application\/pdf|application\/vnd\.|application\/msword|text\/plain|text\/csv)/ },
};

function mediaKind(mime: string): "image" | "video" | "audio" | "document" | null {
  for (const kind of ["image", "video", "audio", "document"] as const) if (MEDIA_LIMITS[kind].mimes.test(mime)) return kind;
  return null;
}

/** Stores a file in the wa-media bucket and returns its public link. */
export async function uploadWaMedia(fd: FormData): Promise<{ error?: string; url?: string; name?: string; mime?: string; size?: number; kind?: "image" | "video" | "audio" | "document" }> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file first." };
  const kind = mediaKind(file.type);
  if (!kind) return { error: "WhatsApp accepts JPG or PNG images, MP4 videos, PDFs and office documents." };
  if (file.size > MEDIA_LIMITS[kind].max) return { error: `That ${kind} is too large. The limit is ${Math.round(MEDIA_LIMITS[kind].max / 1024 / 1024)}MB.` };
  const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 6) || "bin";
  // The local AI Studio demo (/zz-ai-studio, dev only) keeps the file in the page, not in storage.
  if (await isStudioDemo()) {
    if (file.size > 2 * 1024 * 1024) return { error: "In the demo, files up to 2MB can be attached." };
    const url = `data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}`;
    return { url, name: file.name.slice(0, 120), mime: file.type, size: file.size, kind };
  }
  const path = `${c.profile.id}/${randomUUID()}.${ext}`;
  const storage = createAdminClient().storage.from("wa-media");
  const { error } = await storage.upload(path, file, { contentType: file.type, upsert: false });
  if (error) return { error: /bucket/i.test(error.message) ? setupPending("File storage isn't set up yet. Run migration 0066 in Supabase.") : error.message };
  return { url: storage.getPublicUrl(path).data.publicUrl, name: file.name.slice(0, 120), mime: file.type, size: file.size, kind };
}

// ---------------------------------------------------------------------------
// Contacts
// ---------------------------------------------------------------------------

export async function addWaContact(input: { name: string; phone: string; tags?: string[] }): Promise<WaActionState & { duplicate?: { name: string | null } }> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const name = String(input.name ?? "").trim().slice(0, 80);
  if (!name) return { error: "Name and mobile number are required." };
  const phone = normalizePhone(String(input.phone ?? ""), dialOf(c));
  if (!phone) return { error: "Enter a valid mobile number with its country code." };
  const { data: existing } = await c.supabase.from("wa_contacts").select("name").eq("brand_id", c.profile.id).eq("phone", phone).maybeSingle();
  if (existing) return { error: `This number is already saved${existing.name ? ` as ${existing.name}` : ""}.`, duplicate: { name: existing.name as string | null } };
  const { error } = await c.supabase.from("wa_contacts").insert({ brand_id: c.profile.id, name, phone, tags: tagsOf(input.tags ?? []), created_by: c.personId });
  if (error) return { error: /duplicate/i.test(error.message) ? "This number already exists." : error.message };
  refresh();
  return { success: "Contact added." };
}

export interface WaImportResult {
  error?: string;
  added?: number;
  duplicates?: number;
  invalid?: number;
}

/** Bulk add from pasted "Name, Mobile" lines or a CSV (parsed in the browser). Existing numbers are skipped. */
export async function importWaContacts(rows: { name?: string; phone: string }[], tags: string[]): Promise<WaImportResult> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  if (!Array.isArray(rows) || rows.length === 0) return { error: "No contacts found in that list." };
  if (rows.length > 5000) return { error: "Add up to 5,000 contacts at a time." };
  const dial = dialOf(c);
  const tagList = tagsOf(tags ?? []);
  const seen = new Set<string>();
  const clean: { brand_id: string; name: string | null; phone: string; tags: string[]; source: string; created_by: string }[] = [];
  let invalid = 0;
  let repeats = 0;
  for (const r of rows) {
    const phone = normalizePhone(String(r.phone ?? ""), dial);
    if (!phone) {
      invalid++;
      continue;
    }
    if (seen.has(phone)) {
      repeats++;
      continue;
    }
    seen.add(phone);
    clean.push({ brand_id: c.profile.id, name: String(r.name ?? "").trim().slice(0, 80) || null, phone, tags: tagList, source: "import", created_by: c.personId });
  }
  if (!clean.length) return { error: "None of those numbers look valid. Include the country code, e.g. +91 98765 43210." };
  const { data, error } = await c.supabase.from("wa_contacts").upsert(clean, { onConflict: "brand_id,phone", ignoreDuplicates: true }).select("id");
  if (error) return { error: error.message };
  const added = data?.length ?? 0;
  refresh();
  return { added, duplicates: clean.length - added + repeats, invalid };
}

export async function updateWaContact(id: string, input: { name: string; phone: string }): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const name = String(input.name ?? "").trim().slice(0, 80);
  if (!name) return { error: "Name and mobile number are required." };
  const phone = normalizePhone(String(input.phone ?? ""), dialOf(c));
  if (!phone) return { error: "Enter a valid mobile number." };
  const { data: taken } = await c.supabase.from("wa_contacts").select("id, name").eq("brand_id", c.profile.id).eq("phone", phone).neq("id", id).maybeSingle();
  if (taken) return { error: `This number already belongs to ${taken.name || "another contact"}.` };
  const { error } = await c.supabase.from("wa_contacts").update({ name, phone }).eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { error: /duplicate/i.test(error.message) ? "This number already exists." : error.message };
  refresh();
  return { success: "Contact updated." };
}

/** Adds or removes one tag on one or many contacts. */
export async function tagWaContacts(contactIds: string[], tag: string, remove = false): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const name = cleanTag(tag);
  if (!name) return { error: "Enter a tag name." };
  const idList = Array.from(new Set(contactIds)).slice(0, 5000);
  if (!idList.length) return { error: "Select at least one contact." };
  let changed = 0;
  for (let i = 0; i < idList.length; i += 150) {
    const { data } = await c.supabase.from("wa_contacts").select("id, tags").eq("brand_id", c.profile.id).in("id", idList.slice(i, i + 150));
    for (const row of (data ?? []) as { id: string; tags: string[] | null }[]) {
      const tags = row.tags ?? [];
      const has = tags.some((t) => t.toLowerCase() === name.toLowerCase());
      if (remove ? !has : has) continue;
      const next = remove ? tags.filter((t) => t.toLowerCase() !== name.toLowerCase()) : [...tags, name].slice(0, 20);
      const { error } = await c.supabase.from("wa_contacts").update({ tags: next }).eq("id", row.id).eq("brand_id", c.profile.id);
      if (!error) changed++;
    }
  }
  refresh();
  return { success: remove ? "Tag removed." : `Tag applied to ${changed} contact${changed === 1 ? "" : "s"}.` };
}

export async function setWaContactOptIn(id: string, optedIn: boolean): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { error } = await c.supabase
    .from("wa_contacts")
    .update({ opted_in: optedIn, opted_out_at: optedIn ? null : new Date().toISOString(), opt_out_reason: optedIn ? null : "Opted out by your team" })
    .eq("id", id)
    .eq("brand_id", c.profile.id);
  if (error) return { error: error.message };
  refresh();
  return { success: optedIn ? "Contact opted back in." : "Contact opted out. Campaigns skip this number." };
}

export async function deleteWaContacts(contactIds: string[]): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  if (!contactIds.length) return { error: "Select at least one contact." };
  const idList = Array.from(new Set(contactIds)).slice(0, 5000);
  let n = 0;
  for (let i = 0; i < idList.length; i += 150) {
    const { data, error } = await c.supabase.from("wa_contacts").delete().in("id", idList.slice(i, i + 150)).eq("brand_id", c.profile.id).select("id");
    if (error) return { error: error.message };
    n += data?.length ?? 0;
  }
  refresh();
  return { success: `Deleted ${n} contact${n === 1 ? "" : "s"}.` };
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

export interface WaTemplateInput {
  name: string;
  category: "marketing" | "utility";
  language: string;
  headerType: WaHeaderType;
  headerText: string;
  headerExample: string;
  headerMediaUrl: string;
  headerMediaName: string;
  body: string;
  examples: string[];
  footer: string;
  buttons: WaButton[];
}

function cleanButtons(list: WaButton[]): WaButton[] | string {
  if (!Array.isArray(list)) return [];
  if (list.length > 10) return "You can add up to 10 buttons.";
  const count = (t: string) => list.filter((b) => b.type === t).length;
  if (count("url") > 2) return "Up to 2 website buttons.";
  if (count("phone") > 1) return "Only 1 phone number button.";
  if (count("copy_code") > 1) return "Only 1 copy offer code button.";
  const seen = new Set<string>();
  const out: WaButton[] = [];
  for (const b of list) {
    if (b.type === "copy_code") {
      const code = String(b.value ?? "").trim();
      if (!/^[A-Za-z0-9]{1,15}$/.test(code)) return "Offer code: 1 to 15 letters or numbers.";
      out.push({ type: "copy_code", text: "Copy offer code", value: code });
      continue;
    }
    const label = String(b.text ?? "").trim();
    if (!label) return "Add text for every button.";
    if (label.length > 25) return "Keep button text to 25 characters.";
    if (seen.has(label.toLowerCase())) return "Button text must be unique.";
    seen.add(label.toLowerCase());
    if (b.type === "quick_reply") out.push({ type: "quick_reply", text: label });
    else if (b.type === "phone") {
      const phone = normalizePhone(String(b.value ?? ""));
      if (!phone) return `"${label}" needs a phone number with its country code.`;
      out.push({ type: "phone", text: label, value: `+${phone}` });
    } else if (b.type === "url") {
      const url = String(b.value ?? "").trim();
      if (!/^https?:\/\/\S+\.\S+/i.test(url)) return `"${label}" needs a full link starting with https://`;
      const dynamic = b.url_type === "dynamic";
      const example = String(b.example ?? "").trim();
      if (dynamic && !/^https?:\/\/\S+/i.test(example)) return `"${label}" needs a full sample link for review.`;
      out.push({ type: "url", text: label, value: url, url_type: dynamic ? "dynamic" : "static", ...(dynamic ? { example } : {}), tracked: !dynamic && !!b.tracked });
    } else return "Unknown button type.";
  }
  return out;
}

export async function createWaTemplate(input: WaTemplateInput): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const name = String(input.name ?? "").trim().toLowerCase();
  if (!name) return { error: "Add a template name." };
  if (!/^[a-z0-9_]{1,60}$/.test(name)) return { error: "Use lowercase letters, numbers, and underscores only." };
  const body = String(input.body ?? "").trim();
  if (!body) return { error: "Add the body text." };
  if (body.length > 1024) return { error: "Body text must be 1024 characters or fewer." };
  const category = input.category === "utility" ? "utility" : "marketing";
  const language = String(input.language || "en").slice(0, 10);

  const vars = templateVariables(body);
  if (vars.some((v, i) => Number(v) !== i + 1)) return { error: "Number variables in order: {{1}}, {{2}}, {{3}}…" };
  if (/^\{\{\s*\d+\s*\}\}/.test(body) || /\{\{\s*\d+\s*\}\}$/.test(body)) return { error: "Variables can't be at the start or end of the message." };
  const words = body.replace(/\{\{\s*\d+\s*\}\}/g, " ").split(/[^\p{L}\p{N}]+/u).filter(Boolean).length;
  if (vars.length && words < vars.length * 2 + 1) return { error: "Too many variables for this length. Add more text or use fewer variables." };
  const examples = vars.map((_, i) => String(input.examples?.[i] ?? "").trim().slice(0, 60));
  if (examples.some((e) => !e)) return { error: "Add a sample for every variable." };

  const headerType: WaHeaderType = ["text", "image", "video", "document"].includes(input.headerType) ? input.headerType : "none";
  let headerText: string | null = null;
  let headerExample: string | null = null;
  let headerMediaUrl: string | null = null;
  let headerMediaName: string | null = null;
  if (headerType === "text") {
    headerText = String(input.headerText ?? "").trim().slice(0, 60);
    if (!headerText) return { error: "Add the header text, or set the header to None." };
    const hv = templateVariables(headerText);
    if (hv.length > 1 || hv.some((n) => n !== "1")) return { error: "The header supports only one variable, {{1}}." };
    if (hv.length) {
      headerExample = String(input.headerExample ?? "").trim().slice(0, 60);
      if (!headerExample) return { error: "Add a sample for the header variable." };
    }
  } else if (headerType !== "none") {
    headerMediaUrl = String(input.headerMediaUrl ?? "").trim();
    headerMediaName = String(input.headerMediaName ?? "").trim().slice(0, 120) || null;
    if (!/^https:\/\//i.test(headerMediaUrl)) return { error: `Upload a sample ${headerType}. WhatsApp reviews it with the template.` };
  }
  const footer = String(input.footer ?? "").trim().slice(0, 60) || null;
  if (footer && /\{\{\s*\d+\s*\}\}/.test(footer)) return { error: "The footer can't contain variables." };
  const buttons = cleanButtons(input.buttons ?? []);
  if (typeof buttons === "string") return { error: buttons };

  const providerName = `bg_${c.profile.id.replace(/-/g, "").slice(0, 8)}_${name}`;
  let status: "pending" | "approved" = "pending";
  let providerId: string | null = null;
  // The demo never sends templates to WhatsApp: it approves them at once, like test mode.
  if (whatsappTemplatesConnected() && !(await isStudioDemo())) {
    const res = await registerTemplate({ name: providerName, category, language, headerType, headerText, headerExample, headerMediaUrl, body, footer, buttons, examples, trackedBase: trackedLinkBase() });
    if (!res.ok) return { error: `WhatsApp didn't accept this template: ${res.error}` };
    providerId = res.id;
  } else {
    // Test mode: there is no review to wait for.
    status = "approved";
  }

  const { error } = await c.supabase.from("wa_templates").insert({
    brand_id: c.profile.id,
    name,
    category,
    language,
    header_type: headerType,
    header_text: headerText,
    header_example: headerExample,
    header_media_url: headerMediaUrl,
    header_media_name: headerMediaName,
    body,
    examples,
    footer,
    buttons,
    status,
    provider_name: providerName,
    provider_id: providerId,
  });
  if (error) return { error: /duplicate/i.test(error.message) ? "You already have a template with that name." : error.message };
  refresh();
  return { success: status === "approved" ? "Template saved and ready to use (test mode)." : "Template submitted for review. It's usually approved within a few hours." };
}

export async function deleteWaTemplate(id: string): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { data: template } = await c.supabase.from("wa_templates").select("provider_name").eq("id", id).eq("brand_id", c.profile.id).maybeSingle();
  if (!template) return { error: "Template not found." };
  const { error } = await c.supabase.from("wa_templates").delete().eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { error: /foreign key|violates/i.test(error.message) ? "This template is used by a campaign, so it can't be deleted." : error.message };
  if (whatsappTemplatesConnected() && template.provider_name && !(await isStudioDemo())) await removeTemplate(template.provider_name as string);
  refresh();
  return { success: "Template deleted." };
}

/** Pulls the latest review result for the brand's templates. */
export async function syncWaTemplates(): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  if (!whatsappTemplatesConnected() || (await isStudioDemo())) return { success: "Templates are approved instantly in test mode." };
  const { data: mine } = await c.supabase.from("wa_templates").select("id, provider_name, status").eq("brand_id", c.profile.id);
  const statuses = await fetchTemplateStatuses();
  let changed = 0;
  for (const t of (mine ?? []) as { id: string; provider_name: string | null; status: string }[]) {
    const live = t.provider_name ? statuses.get(t.provider_name) : undefined;
    if (!live || live.status === t.status) continue;
    await c.supabase.from("wa_templates").update({ status: live.status, rejection_reason: live.reason }).eq("id", t.id);
    changed++;
  }
  refresh();
  return { success: changed ? `${changed} template${changed === 1 ? "" : "s"} updated.` : "Everything is up to date." };
}

// ---------------------------------------------------------------------------
// Campaigns
// ---------------------------------------------------------------------------

export interface WaTemplateChoice {
  templateId: string;
  variables: Record<string, string>;
  headerValue: string;
  buttonValues: string[];
}
export interface WaCampaignInput {
  name: string;
  description: string;
  /** The reviewed selection: contact ids. */
  contactIds: string[];
  audienceLabel: string;
  template: WaTemplateChoice;
  /** A/B test: half the audience (picked at random) gets this template instead. */
  templateB: WaTemplateChoice | null;
  sendMode: "now" | "scheduled";
  /** ISO time, from the browser's clock. */
  scheduledAt: string | null;
  frequencyCapHours: number;
  timezone: string;
}

type TemplateCheck = TemplateLite & { status: string };

async function checkTemplateChoice(c: Ctx, choice: WaTemplateChoice): Promise<{ error: string } | { template: TemplateCheck; variables: Record<string, string>; headerValue: string | null; buttonValues: string[] }> {
  const { data } = await c.supabase.from("wa_templates").select(TEMPLATE_SEND_COLUMNS).eq("id", choice?.templateId ?? "").eq("brand_id", c.profile.id).maybeSingle();
  const template = data as unknown as TemplateCheck | null;
  if (!template) return { error: "Select an approved template." };
  if (template.status !== "approved") return { error: `"${template.name}" is still waiting for approval.` };
  const variables: Record<string, string> = {};
  for (const v of templateVariables(template.body)) {
    const value = String(choice.variables?.[v] ?? "").trim().slice(0, 200);
    if (!value) return { error: `Fill in a value for every variable in "${template.name}", or switch it to Contact's Name.` };
    variables[v] = value;
  }
  let headerValue: string | null = null;
  if (headerNeedsValue(template)) {
    headerValue = String(choice.headerValue ?? "").trim().slice(0, 500) || (template.header_type !== "text" ? template.header_media_url : null);
    if (!headerValue) return { error: template.header_type === "text" ? `Fill in the header text for "${template.name}".` : `Provide a public ${template.header_type} link for the header of "${template.name}".` };
    if (template.header_type !== "text" && !/^https:\/\//i.test(headerValue)) return { error: "The header file must be a public https:// link." };
  }
  const dyn = dynamicButtons(template.buttons ?? []);
  const buttonValues = dyn.map((_, i) => String(choice.buttonValues?.[i] ?? "").trim().slice(0, 200));
  if (buttonValues.some((v) => !v)) return { error: `Fill in the button value${dyn.length > 1 ? "s" : ""} for "${template.name}".` };
  return { template, variables, headerValue, buttonValues };
}

export async function createWaCampaign(input: WaCampaignInput): Promise<{ error?: string; id?: string; success?: string }> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const name = String(input.name ?? "").trim().slice(0, 90);
  if (!name) return { error: "Campaign name is required." };
  const account = await activeAccount(c);
  if (!account) return { error: "Switch WhatsApp on first." };
  if (account.status !== "active") return { error: "WhatsApp is paused. Resume it in Settings to send campaigns." };

  const a = await checkTemplateChoice(c, input.template);
  if ("error" in a) return { error: a.error };
  let b: Exclude<Awaited<ReturnType<typeof checkTemplateChoice>>, { error: string }> | null = null;
  if (input.templateB) {
    const checked = await checkTemplateChoice(c, input.templateB);
    if ("error" in checked) return { error: checked.error };
    if (checked.template.id === a.template.id) return { error: "Template B must be different from template A." };
    b = checked;
  }

  // The audience is resolved here, from the brand's own contacts: opted-out people are never targeted.
  const wanted = Array.from(new Set(input.contactIds ?? [])).slice(0, 20000);
  const people: { id: string; name: string | null; phone: string }[] = [];
  for (let i = 0; i < wanted.length; i += 150) {
    const { data } = await c.supabase.from("wa_contacts").select("id, name, phone").eq("brand_id", c.profile.id).eq("opted_in", true).in("id", wanted.slice(i, i + 150));
    people.push(...((data ?? []) as { id: string; name: string | null; phone: string }[]));
  }
  if (!people.length) return { error: "Select an audience with at least one contact." };
  if (b && people.length < 2) return { error: "An A/B test needs at least 2 recipients." };

  const later = input.sendMode === "scheduled";
  let scheduledAt: string | null = null;
  if (later) {
    const when = new Date(String(input.scheduledAt ?? ""));
    if (Number.isNaN(when.getTime())) return { error: "Pick a date and time." };
    if (when.getTime() < Date.now() + 60_000) return { error: "Pick a time in the future." };
    scheduledAt = when.toISOString();
  }
  // Charged once: now for a send, at scheduling time for a scheduled campaign (the cron that
  // sends it later doesn't charge), the same as email campaigns.
  const gate = await gateActionFeature(c.profile.id, "brand.marketing_send");
  if (!gate.ok) return { error: gate.error };
  const cap = [24, 72, 168].includes(Number(input.frequencyCapHours)) ? Number(input.frequencyCapHours) : null;

  // Random, even split so neither variant gets a biased half.
  const shuffled = b ? [...people].sort(() => Math.random() - 0.5) : people;
  const half = b ? Math.ceil(shuffled.length / 2) : shuffled.length;
  const abGroupId = b ? randomUUID() : null;
  const variants = b
    ? [
        { choice: a, people: shuffled.slice(0, half), variant: "A" as const },
        { choice: b, people: shuffled.slice(half), variant: "B" as const },
      ]
    : [{ choice: a, people: shuffled, variant: null }];

  const created: string[] = [];
  for (const v of variants) {
    const { data: row, error } = await c.supabase
      .from("wa_campaigns")
      .insert({
        brand_id: c.profile.id,
        name: v.variant ? `${name} — ${v.variant}` : name,
        description: String(input.description ?? "").trim().slice(0, 300) || null,
        template_id: v.choice.template.id,
        audience: { label: String(input.audienceLabel ?? "").slice(0, 200) },
        variables: v.choice.variables,
        header_value: v.choice.headerValue,
        button_values: v.choice.buttonValues,
        frequency_cap_hours: cap,
        ab_group_id: abGroupId,
        ab_variant: v.variant,
        timezone: String(input.timezone || "UTC").slice(0, 60),
        status: later ? "scheduled" : "draft",
        scheduled_at: scheduledAt,
        total: v.people.length,
        created_by: c.personId,
      })
      .select("id")
      .single();
    if (error || !row) return { error: error?.message ?? "Could not create the campaign." };
    const id = row.id as string;
    created.push(id);
    for (let i = 0; i < v.people.length; i += 150) {
      const { error: recipientError } = await c.supabase
        .from("wa_campaign_recipients")
        .insert(v.people.slice(i, i + 150).map((p) => ({ brand_id: c.profile.id, campaign_id: id, contact_id: p.id, contact_name: p.name, phone: p.phone })));
      if (recipientError) return { error: recipientError.message };
    }
  }

  if (!later) {
    for (const id of created) {
      const run = await runCampaign(id, c.personId);
      if (run.error) {
        await c.supabase.from("wa_campaigns").update({ status: "failed", last_error: run.error }).eq("id", id);
        refresh();
        return { error: run.error, id: created[0] };
      }
    }
  }
  refresh();
  return { id: created[0], success: later ? "Campaign scheduled." : whatsappConnected() ? "Campaign launched." : "Campaign launched in test mode: messages are queued until BrandGills' WhatsApp line is connected." };
}

async function ownCampaign(c: Ctx, id: string) {
  const { data } = await c.supabase.from("wa_campaigns").select("id, status, name").eq("id", id).eq("brand_id", c.profile.id).maybeSingle();
  return data as { id: string; status: string; name: string } | null;
}

/** Starts a draft or scheduled campaign now, or keeps a large / interrupted one going. */
export async function continueWaCampaign(id: string): Promise<WaActionState & { remaining?: number }> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const campaign = await ownCampaign(c, id);
  if (!campaign) return { error: "Campaign not found." };
  if (campaign.status === "cancelled") return { error: "This campaign was cancelled." };
  if (campaign.status === "scheduled" || campaign.status === "draft") {
    const gate = await gateActionFeature(c.profile.id, "brand.marketing_send", `whatsapp:${id}`);
    if (!gate.ok) return { error: gate.error };
  }
  const run = await runCampaign(id, c.personId);
  if (run.error) return { error: run.error };
  refresh();
  return { success: run.remaining ? `Sending: ${run.remaining} number${run.remaining === 1 ? "" : "s"} still to go.` : "Campaign launched.", remaining: run.remaining };
}

export async function cancelWaCampaign(id: string): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { error } = await c.supabase.from("wa_campaigns").update({ status: "cancelled" }).eq("id", id).eq("brand_id", c.profile.id).in("status", ["draft", "scheduled", "sending"]);
  if (error) return { error: error.message };
  refresh();
  return { success: "Campaign cancelled." };
}

export async function deleteWaCampaign(id: string): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const campaign = await ownCampaign(c, id);
  if (!campaign) return { error: "Campaign not found." };
  if (campaign.status === "sending" || campaign.status === "scheduled") return { error: "Could not delete: a running or scheduled campaign can't be removed." };
  const { error } = await c.supabase.from("wa_campaigns").delete().eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { error: error.message };
  refresh();
  return { success: "Campaign deleted." };
}

/** Sends again, inside the same campaign, to numbers whose last attempt failed or was skipped. */
export async function resendWaCampaign(id: string, recipientIds: string[]): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const campaign = await ownCampaign(c, id);
  if (!campaign) return { error: "Campaign not found." };
  if (campaign.status !== "sent" && campaign.status !== "failed") return { error: campaign.status === "sending" ? "Still sending. Try again in a moment." : "Resend is available after the campaign is sent." };
  const chosen = Array.from(new Set(recipientIds)).slice(0, 20000);
  if (!chosen.length) return { error: "Nothing to resend." };
  const gate = await gateActionFeature(c.profile.id, "brand.marketing_send", `whatsapp:${id}`);
  if (!gate.ok) return { error: gate.error };

  let reset = 0;
  for (let i = 0; i < chosen.length; i += 150) {
    const { data } = await c.supabase
      .from("wa_campaign_recipients")
      .update({ status: "pending", error: null, last_attempt_at: null, provider_message_id: null })
      .eq("campaign_id", id)
      .eq("brand_id", c.profile.id)
      .in("status", ["failed", "skipped"])
      .in("id", chosen.slice(i, i + 150))
      .select("id");
    reset += data?.length ?? 0;
  }
  if (!reset) return { error: "Nothing to resend." };
  await startRound(id, c.profile.id, "resend", c.personId);
  const { data: current } = await c.supabase.from("wa_campaigns").select("resend_count").eq("id", id).maybeSingle();
  await c.supabase.from("wa_campaigns").update({ status: "sending", resend_count: Number(current?.resend_count ?? 0) + 1 }).eq("id", id);
  const run = await runCampaign(id, c.personId);
  refresh();
  if (run.error) return { error: run.error };
  return { success: `Resent to ${reset} number${reset === 1 ? "" : "s"}. Delivery and read ticks update as WhatsApp reports them.` };
}

// ---------------------------------------------------------------------------
// Inbox
// ---------------------------------------------------------------------------

async function conversationFor(c: Ctx, conversationId: string) {
  const { data } = await c.supabase
    .from("wa_conversations")
    .select("id, last_inbound_at, contact:wa_contacts(id, name, phone, opted_in)")
    .eq("id", conversationId)
    .eq("brand_id", c.profile.id)
    .maybeSingle();
  if (!data) return null;
  const contact = (Array.isArray(data.contact) ? data.contact[0] : data.contact) as { id: string; name: string | null; phone: string; opted_in: boolean } | null;
  return contact ? { id: data.id as string, last_inbound_at: data.last_inbound_at as string | null, contact } : null;
}

const WINDOW_CLOSED = "The 24-hour reply window has closed. Send an approved template to restart the conversation.";

/** Everything a free-form send needs: the thread, an open reply window and an active line. */
async function replyTarget(c: Ctx, conversationId: string) {
  const conv = await conversationFor(c, conversationId);
  if (!conv) return { error: "Conversation not found." };
  if (!conv.contact.opted_in) return { error: "This contact opted out of your messages." };
  if (!replyWindowOpen(conv.last_inbound_at, Date.now())) return { error: WINDOW_CLOSED };
  const account = await activeAccount(c);
  if (!account || account.status !== "active") return { error: "WhatsApp is paused. Resume it in Settings." };
  return { conv, account };
}

export async function sendWaReply(conversationId: string, body: string, replyToId?: string | null): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const message = body.trim().slice(0, 4000);
  if (!message) return { error: "Write a message first." };
  const t = await replyTarget(c, conversationId);
  if ("error" in t) return { error: t.error };
  const out = await deliverText(c.supabase, { brandId: c.profile.id, conversationId: t.conv.id, contact: t.conv.contact, body: message, replyToId, sentBy: c.personId, phoneNumberId: t.account.phone_number_id });
  revalidatePath(`${BASE}/inbox`);
  return out.status === "failed" ? { error: `Not sent: ${out.error}` } : { success: "Sent." };
}

/** Sends a file that uploadWaMedia() already stored, with an optional caption. */
export async function sendWaMedia(conversationId: string, file: { url: string; mime: string; name: string; caption: string }, replyToId?: string | null): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const kind = mediaKind(String(file?.mime ?? ""));
  const url = String(file?.url ?? "");
  // Only files this brand uploaded to our own bucket can be sent.
  if (!kind || !url.includes(`/wa-media/${c.profile.id}/`)) return { error: "That file can't be sent." };
  const t = await replyTarget(c, conversationId);
  if ("error" in t) return { error: t.error };
  const out = await deliverMedia(c.supabase, {
    brandId: c.profile.id,
    conversationId: t.conv.id,
    contact: t.conv.contact,
    type: kind,
    url,
    mime: file.mime,
    fileName: String(file.name ?? "").slice(0, 120) || null,
    caption: String(file.caption ?? "").trim().slice(0, 1024),
    replyToId,
    sentBy: c.personId,
    phoneNumberId: t.account.phone_number_id,
  });
  revalidatePath(`${BASE}/inbox`);
  return out.status === "failed" ? { error: `Not sent: ${out.error}` } : { success: "Sent." };
}

export async function sendWaTemplate(conversationId: string, choice: WaTemplateChoice): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const conv = await conversationFor(c, conversationId);
  if (!conv) return { error: "Conversation not found." };
  if (!conv.contact.opted_in) return { error: "This contact opted out of your messages." };
  const checked = await checkTemplateChoice(c, choice);
  if ("error" in checked) return { error: checked.error };
  const account = await activeAccount(c);
  if (!account || account.status !== "active") return { error: "WhatsApp is paused. Resume it in Settings." };
  const out = await deliverTemplate(c.supabase, {
    brandId: c.profile.id,
    contact: conv.contact,
    template: checked.template,
    values: { variables: checked.variables, headerValue: checked.headerValue, buttonValues: checked.buttonValues },
    sentBy: c.personId,
    phoneNumberId: account.phone_number_id,
  });
  revalidatePath(`${BASE}/inbox`);
  return out.status === "failed" ? { error: `Not sent: ${out.error}` } : { success: "Template sent." };
}

/** "Tap to retry" on a message that failed: sends the same text again. */
export async function retryWaMessage(messageId: string): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { data: m } = await c.supabase.from("wa_messages").select("id, conversation_id, kind, body, status, reply_to_id").eq("id", messageId).eq("brand_id", c.profile.id).maybeSingle();
  if (m && m.status === "failed" && m.kind === "template") {
    const { data: account } = await c.supabase.from("wa_accounts").select("status, phone_number_id").eq("brand_id", c.profile.id).maybeSingle();
    if (account?.status !== "active") return { error: "WhatsApp is paused. Resume it in Settings to send messages." };
    const out = await resendTemplateMessage(c.supabase, { brandId: c.profile.id, messageId, phoneNumberId: (account.phone_number_id as string | null) ?? null });
    revalidatePath(`${BASE}/inbox`);
    return out.status === "failed" ? { error: `Not sent: ${out.error}` } : { success: out.status === "queued" ? "Queued. It goes out once the WhatsApp line is connected." : "Sent." };
  }
  if (!m || m.status !== "failed" || m.kind !== "text") return { error: "This message can't be sent again." };
  const t = await replyTarget(c, m.conversation_id as string);
  if ("error" in t) return { error: t.error };
  await c.supabase.from("wa_messages").update({ hidden: true }).eq("id", messageId).eq("brand_id", c.profile.id);
  const out = await deliverText(c.supabase, { brandId: c.profile.id, conversationId: t.conv.id, contact: t.conv.contact, body: m.body as string, replyToId: m.reply_to_id as string | null, sentBy: c.personId, phoneNumberId: t.account.phone_number_id });
  revalidatePath(`${BASE}/inbox`);
  return out.status === "failed" ? { error: `Not sent: ${out.error}` } : { success: "Sent." };
}

/** Sends a copy of a message to other chats (each needs an open reply window). */
export async function forwardWaMessage(messageId: string, conversationIds: string[]): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { data: m } = await c.supabase.from("wa_messages").select("kind, body, media_type, media_url, media_mime, file_name").eq("id", messageId).eq("brand_id", c.profile.id).maybeSingle();
  if (!m || m.kind === "note") return { error: "This message can't be forwarded." };
  const ownFile = typeof m.media_url === "string" && m.media_url.includes(`/wa-media/${c.profile.id}/`);
  if (m.kind === "media" && !ownFile) return { error: "Files received from customers can't be forwarded yet. Download it and attach it instead." };
  let sent = 0;
  let closed = 0;
  for (const id of Array.from(new Set(conversationIds)).slice(0, 20)) {
    const t = await replyTarget(c, id);
    if ("error" in t) {
      closed++;
      continue;
    }
    const base = { brandId: c.profile.id, conversationId: t.conv.id, contact: t.conv.contact, sentBy: c.personId, phoneNumberId: t.account.phone_number_id };
    const out =
      m.kind === "media" && ownFile
        ? await deliverMedia(c.supabase, { ...base, type: m.media_type as "image" | "video" | "audio" | "document", url: m.media_url as string, mime: (m.media_mime as string) || "application/octet-stream", fileName: m.file_name as string | null, caption: (m.body as string) || "" })
        : await deliverText(c.supabase, { ...base, body: m.body as string });
    if (out.status !== "failed") sent++;
  }
  revalidatePath(`${BASE}/inbox`);
  if (!sent) return { error: closed ? "Not forwarded: the 24-hour reply window is closed for those chats." : "Could not forward the message." };
  return { success: `Message forwarded${closed ? ` to ${sent} chat${sent === 1 ? "" : "s"} (${closed} skipped: reply window closed)` : ""}.` };
}

export async function addWaNote(conversationId: string, body: string): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const note = body.trim().slice(0, 2000);
  if (!note) return { error: "Write the note first." };
  const conv = await conversationFor(c, conversationId);
  if (!conv) return { error: "Conversation not found." };
  const { error } = await c.supabase.from("wa_messages").insert({
    brand_id: c.profile.id,
    conversation_id: conv.id,
    contact_id: conv.contact.id,
    direction: "out",
    kind: "note",
    body: note,
    status: "sent",
    sent_by: c.personId,
  });
  if (error) return { error: error.message };
  revalidatePath(`${BASE}/inbox`);
  return { success: "Note added. Only your team can see it." };
}

/** Deletes an internal note, or hides a message from the inbox ("delete for me"). */
export async function removeWaMessage(messageId: string): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { data: m } = await c.supabase.from("wa_messages").select("kind").eq("id", messageId).eq("brand_id", c.profile.id).maybeSingle();
  if (!m) return { error: "Message not found." };
  const q = m.kind === "note" ? c.supabase.from("wa_messages").delete() : c.supabase.from("wa_messages").update({ hidden: true });
  const { error } = await q.eq("id", messageId).eq("brand_id", c.profile.id);
  if (error) return { error: error.message };
  revalidatePath(`${BASE}/inbox`);
  return { success: m.kind === "note" ? "Note deleted." : "Removed from your inbox." };
}

export async function starWaMessage(messageId: string, starred: boolean): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { error } = await c.supabase.from("wa_messages").update({ starred }).eq("id", messageId).eq("brand_id", c.profile.id);
  if (error) return { error: error.message };
  revalidatePath(`${BASE}/inbox`);
  return { success: starred ? "Starred." : "Star removed." };
}

/** Reacts to a message with an emoji; an empty emoji removes the reaction. */
export async function reactWaMessage(messageId: string, emoji: string): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { data: m } = await c.supabase
    .from("wa_messages")
    .select("id, provider_message_id, conversation_id, contact:wa_contacts(phone)")
    .eq("id", messageId)
    .eq("brand_id", c.profile.id)
    .maybeSingle();
  if (!m?.provider_message_id) return { error: "Only messages WhatsApp has delivered can be reacted to." };
  const symbol = Array.from(String(emoji ?? "")).slice(0, 4).join("");
  if (whatsappConnected()) {
    const phone = ((Array.isArray(m.contact) ? m.contact[0] : m.contact) as { phone: string } | null)?.phone;
    const account = await activeAccount(c);
    if (!phone || !account) return { error: "Could not react to this message." };
    const res = await sendReaction({ to: phone, messageId: m.provider_message_id as string, emoji: symbol, phoneNumberId: account.phone_number_id });
    if (!res.ok) return { error: /131047|re-engagement|24/i.test(res.error) ? "Reactions only work inside the 24-hour reply window." : res.error };
  }
  const { error } = await c.supabase.from("wa_messages").update({ reaction: symbol || null }).eq("id", messageId).eq("brand_id", c.profile.id);
  if (error) return { error: error.message };
  revalidatePath(`${BASE}/inbox`);
  return { success: symbol ? "Reaction sent." : "Reaction removed." };
}

export async function updateWaConversation(conversationId: string, patch: { status?: WaConversationStatus; labels?: string[]; assign?: "me" | "none" }): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const update: Record<string, unknown> = {};
  if (patch.status && ["open", "pending", "resolved"].includes(patch.status)) update.status = patch.status;
  if (patch.labels) update.labels = Array.from(new Set(patch.labels.map((l) => l.trim()).filter(Boolean))).slice(0, 10);
  if (patch.assign) update.assigned_to = patch.assign === "me" ? c.personId : null;
  if (!Object.keys(update).length) return undefined;
  const { error } = await c.supabase.from("wa_conversations").update(update).eq("id", conversationId).eq("brand_id", c.profile.id);
  if (error) return { error: error.message };
  revalidatePath(`${BASE}/inbox`);
  return { success: patch.status ? `Marked ${patch.status}.` : patch.assign ? (patch.assign === "me" ? "Assigned to you." : "Unassigned.") : "Labels updated." };
}

export async function markWaRead(conversationId: string): Promise<void> {
  const c = await ctx();
  if ("error" in c) return;
  await c.supabase.from("wa_conversations").update({ unread_count: 0 }).eq("id", conversationId).eq("brand_id", c.profile.id).gt("unread_count", 0);
}

export async function markWaUnread(conversationId: string): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { error } = await c.supabase.from("wa_conversations").update({ unread_count: 1 }).eq("id", conversationId).eq("brand_id", c.profile.id).eq("unread_count", 0);
  if (error) return { error: error.message };
  revalidatePath(`${BASE}/inbox`);
  return { success: "Marked unread." };
}

/** "AI active": switches the AI replies for one chat on or off. */
export async function setWaAi(conversationId: string, on: boolean): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const conv = await conversationFor(c, conversationId);
  if (!conv) return { error: "Conversation not found." };
  const { error } = await c.supabase.from("wa_conversations").update({ ai_enabled: on }).eq("id", conv.id).eq("brand_id", c.profile.id);
  if (error) return { error: /ai_enabled/.test(error.message) ? setupPending("AI replies need the database update 0067_wa_ai_replies.sql.") : error.message };
  revalidatePath(`${BASE}/inbox`);
  return { success: on ? "AI is now answering this chat." : "AI is off for this chat." };
}

/** "Create lead": saves the chat's contact under a name and tags it "lead". */
export async function createWaLead(conversationId: string, name: string): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const clean = name.trim().replace(/\s+/g, " ").slice(0, 120);
  if (!clean) return { error: "Enter the lead's name." };
  const conv = await conversationFor(c, conversationId);
  if (!conv) return { error: "Conversation not found." };
  const { data: contact } = await c.supabase.from("wa_contacts").select("tags").eq("id", conv.contact.id).eq("brand_id", c.profile.id).maybeSingle();
  if (!contact) return { error: "Contact not found." };
  const tags = Array.isArray(contact.tags) ? (contact.tags as string[]) : [];
  const next = tags.some((t) => t.toLowerCase() === "lead") ? tags : [...tags, "lead"];
  const { error } = await c.supabase.from("wa_contacts").update({ name: clean, tags: next }).eq("id", conv.contact.id).eq("brand_id", c.profile.id);
  if (error) return { error: error.message };
  revalidatePath(`${BASE}/inbox`);
  revalidatePath(`${BASE}/contacts`);
  return { success: `${clean} is saved as a lead.` };
}

/** Opens (or finds) the chat thread for a contact; returns its id. */
export async function openWaConversation(contactId: string): Promise<{ error?: string; id?: string }> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { data: contact } = await c.supabase.from("wa_contacts").select("id").eq("id", contactId).eq("brand_id", c.profile.id).maybeSingle();
  if (!contact) return { error: "Contact not found." };
  if (await isStudioDemo()) return { error: "Demo: chats open in the WhatsApp inbox, which isn't part of this demo." };
  const id = await ensureConversation(c.supabase, c.profile.id, contactId);
  if (!id) return { error: "Could not open the conversation." };
  revalidatePath(`${BASE}/inbox`);
  return { id };
}

// ---------------------------------------------------------------------------
// Inbox settings: labels and quick replies
// ---------------------------------------------------------------------------

const COLOR = /^#[0-9a-fA-F]{6}$/;

export async function saveWaLabel(id: string | null, name: string, color: string): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const label = String(name ?? "").trim().slice(0, 30);
  if (!label) return { error: "Give the label a name." };
  const shade = COLOR.test(color) ? color : "#B8860B";
  if (id) {
    const { data: old } = await c.supabase.from("wa_labels").select("name").eq("id", id).eq("brand_id", c.profile.id).maybeSingle();
    if (!old) return { error: "Label not found." };
    const { error } = await c.supabase.from("wa_labels").update({ name: label, color: shade }).eq("id", id).eq("brand_id", c.profile.id);
    if (error) return { error: /duplicate/i.test(error.message) ? "You already have a label with that name." : error.message };
    // Chats carry label names: rename them too.
    if (old.name !== label) {
      const { data: tagged } = await c.supabase.from("wa_conversations").select("id, labels").eq("brand_id", c.profile.id).contains("labels", [old.name as string]);
      for (const row of (tagged ?? []) as { id: string; labels: string[] }[]) {
        await c.supabase.from("wa_conversations").update({ labels: row.labels.map((l) => (l === old.name ? label : l)) }).eq("id", row.id);
      }
    }
  } else {
    const { error } = await c.supabase.from("wa_labels").insert({ brand_id: c.profile.id, name: label, color: shade });
    if (error) return { error: /duplicate/i.test(error.message) ? "You already have a label with that name." : error.message };
  }
  refresh();
  return { success: "Label saved." };
}

export async function deleteWaLabel(id: string): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { data: old } = await c.supabase.from("wa_labels").select("name").eq("id", id).eq("brand_id", c.profile.id).maybeSingle();
  if (!old) return { error: "Label not found." };
  const { error } = await c.supabase.from("wa_labels").delete().eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { error: error.message };
  const { data: tagged } = await c.supabase.from("wa_conversations").select("id, labels").eq("brand_id", c.profile.id).contains("labels", [old.name as string]);
  for (const row of (tagged ?? []) as { id: string; labels: string[] }[]) {
    await c.supabase.from("wa_conversations").update({ labels: row.labels.filter((l) => l !== old.name) }).eq("id", row.id);
  }
  refresh();
  return { success: "Label deleted." };
}

/** WhatsApp Business's standard set: New customer, Pending payment, Order complete, Follow-up. */
export async function addDefaultWaLabels(): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { error } = await c.supabase
    .from("wa_labels")
    .upsert(WA_DEFAULT_LABELS.map((l) => ({ brand_id: c.profile.id, ...l })), { onConflict: "brand_id,name", ignoreDuplicates: true });
  if (error) return { error: error.message };
  refresh();
  return { success: "Default labels added." };
}

export async function saveWaQuickReply(id: string | null, shortcut: string, message: string): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const key = String(shortcut ?? "").trim().toLowerCase().replace(/^\/+/, "").replace(/[^a-z0-9_-]/g, "").slice(0, 24);
  const body = String(message ?? "").trim().slice(0, 1000);
  if (!key) return { error: "Add a shortcut, e.g. price." };
  if (!body) return { error: "Write the message it inserts." };
  const row = { brand_id: c.profile.id, shortcut: key, message: body };
  const { error } = id ? await c.supabase.from("wa_quick_replies").update(row).eq("id", id).eq("brand_id", c.profile.id) : await c.supabase.from("wa_quick_replies").insert(row);
  if (error) return { error: /duplicate/i.test(error.message) ? `You already have a quick reply called /${key}.` : error.message };
  refresh();
  return { success: "Quick reply saved." };
}

export async function deleteWaQuickReply(id: string): Promise<WaActionState> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const { error } = await c.supabase.from("wa_quick_replies").delete().eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { error: error.message };
  refresh();
  return { success: "Quick reply deleted." };
}

// ---------------------------------------------------------------------------
// Campaign reports (read by the Resend and Summary popups)
// ---------------------------------------------------------------------------

export async function loadWaCampaignReport(id: string): Promise<{ error?: string; recipients?: WaRecipient[]; rounds?: WaRound[]; total?: number; delivered?: number }> {
  const c = await ctx();
  if ("error" in c) return { error: c.error };
  const detail = await getWaCampaign(c.profile.id, id);
  if (!detail) return { error: "Campaign not found." };
  return { recipients: detail.recipients, rounds: detail.rounds, total: detail.campaign.stats.total, delivered: detail.campaign.stats.delivered };
}
