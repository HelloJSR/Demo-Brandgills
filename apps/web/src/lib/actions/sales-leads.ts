"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { setupPending } from "@/lib/setup-pending";
import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import { LEAD_STATUSES, type LeadStatus } from "@/lib/sales-leads";

export type LeadActionState = { error?: string; success?: string } | undefined;

const text = (fd: FormData, k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);

/** A web address as typed ("example.com") → https://example.com; "" when empty; null when it isn't one. */
function webAddress(raw: string): string | null {
  if (!raw) return "";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const u = new URL(withScheme);
    return /\./.test(u.hostname) ? u.toString() : null;
  } catch {
    return null;
  }
}

function readDetails(fd: FormData): { error: string } | { values: Record<string, string | null> } {
  const business = text(fd, "business_name", 160);
  const contact = text(fd, "contact_name", 120);
  const phone = text(fd, "phone", 30);
  const email = text(fd, "email", 160).toLowerCase();
  const social = webAddress(text(fd, "social_url", 300));
  const website = webAddress(text(fd, "website", 300));
  if (!business) return { error: "Enter the client's business name." };
  if (!contact) return { error: "Enter the name of the contact person." };
  if (!/^\+?[\d\s()-]{7,}$/.test(phone)) return { error: "Enter a valid contact number." };
  if (email && !/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter a valid e-mail address, or leave it empty." };
  if (social === null) return { error: "The social media link isn't a valid web address." };
  if (website === null) return { error: "The website isn't a valid web address." };
  return {
    values: {
      business_name: business,
      contact_name: contact,
      phone,
      email: email || null,
      address: text(fd, "address", 400) || null,
      country: COUNTRY_OPTIONS.some((c) => c.code === text(fd, "country", 2)) ? text(fd, "country", 2) : null,
      state: text(fd, "state", 80) || null,
      city: text(fd, "city", 80) || null,
      social_url: social || null,
      website: website || null,
      requirements: text(fd, "requirements", 2000) || null,
    },
  };
}

const readStatus = (fd: FormData): LeadStatus | null => {
  const s = String(fd.get("status") ?? "");
  return (LEAD_STATUSES as readonly string[]).includes(s) ? (s as LeadStatus) : null;
};

/**
 * "Interested" needs migration 0086. Until it's run, the database refuses it, so the
 * lead is kept as "On process" (the status before it existed) instead of failing.
 */
const interestedRefused = (message: string | undefined, status: string) => status === "interested" && /status_check|violates check constraint/i.test(message ?? "");
/** What a member sees when saving fails: never the database's own message. */
function saveFailed(message: string | undefined): string {
  if (/sales_leads|sales_lead_updates/.test(message ?? "") && /does not exist|schema cache|relation/i.test(message ?? "")) return setupPending("My Leads needs migration 0073 — run it in Supabase first.");
  console.error(`[sales-leads] save failed: ${message ?? "unknown error"}`);
  return "Couldn't save the lead. Please try again in a moment.";
}

const afterWrite = () => {
  revalidatePath("/sales/leads");
  revalidatePath("/sales/customers");
};

export async function createLead(_prev: LeadActionState, fd: FormData): Promise<LeadActionState> {
  const me = await requireRole("sales");
  const d = readDetails(fd);
  if ("error" in d) return { error: d.error };
  let status: LeadStatus = readStatus(fd) ?? "on_process";
  const note = text(fd, "status_note", 1000);
  const supabase = await createClient();
  const insert = (st: LeadStatus) => supabase.from("sales_leads").insert({ ...d.values, sales_id: me.id, status: st, status_note: note || null }).select("id").single();
  let { data, error } = await insert(status);
  if (error && interestedRefused(error.message, status)) {
    setupPending("The Interested status needs migration 0086 — leads are saved as On process until it's run.");
    status = "on_process";
    ({ data, error } = await insert(status));
  }
  if (error || !data) return { error: saveFailed(error?.message) };
  await supabase.from("sales_lead_updates").insert({ lead_id: data.id, sales_id: me.id, status, note: note || null });
  afterWrite();
  // Back to My Leads once it is saved.
  redirect("/sales/leads");
}

export async function updateLead(id: string, _prev: LeadActionState, fd: FormData): Promise<LeadActionState> {
  const me = await requireRole("sales");
  const d = readDetails(fd);
  if ("error" in d) return { error: d.error };
  const supabase = await createClient();
  const { error } = await supabase
    .from("sales_leads")
    .update({ ...d.values, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("sales_id", me.id);
  if (error) return { error: saveFailed(error.message) };
  afterWrite();
  revalidatePath(`/sales/leads/${id}`);
  redirect("/sales/leads");
}

/** Moves a lead to a new status and keeps the comment (what the client said) in its history. */
export async function setLeadStatus(id: string, _prev: LeadActionState, fd: FormData): Promise<LeadActionState> {
  const me = await requireRole("sales");
  let status = readStatus(fd);
  if (!status) return { error: "Choose a status." };
  const note = text(fd, "status_note", 1000);
  if (!note) return { error: "Write a short comment: what did the client say?" };
  const supabase = await createClient();
  const update = (st: LeadStatus) =>
    supabase.from("sales_leads").update({ status: st, status_note: note, updated_at: new Date().toISOString() }).eq("id", id).eq("sales_id", me.id).select("id").maybeSingle();
  let { data, error } = await update(status);
  if (error && interestedRefused(error.message, status)) {
    setupPending("The Interested status needs migration 0086 — leads are saved as On process until it's run.");
    status = "on_process";
    ({ data, error } = await update(status));
  }
  if (error) return { error: saveFailed(error.message) };
  if (!data) return { error: "Lead not found." };
  await supabase.from("sales_lead_updates").insert({ lead_id: id, sales_id: me.id, status, note });
  afterWrite();
  revalidatePath(`/sales/leads/${id}`);
  redirect("/sales/leads");
}

export async function deleteLead(id: string, _prev: LeadActionState, _fd: FormData): Promise<LeadActionState> {
  const me = await requireRole("sales");
  const supabase = await createClient();
  const { error } = await supabase.from("sales_leads").delete().eq("id", id).eq("sales_id", me.id);
  if (error) {
    console.error(`[sales-leads] delete failed: ${error.message}`);
    return { error: "Couldn't delete the lead. Please try again in a moment." };
  }
  afterWrite();
  return { success: "Lead deleted." };
}

/**
 * My Leads list → the status dropdown on a row: a quick status change, without
 * a comment. The history still records it ("Changed from the list").
 */
export async function quickLeadStatus(id: string, next: string): Promise<{ ok: true; status: LeadStatus } | { ok: false; error: string }> {
  const me = await requireRole("sales");
  if (!(LEAD_STATUSES as readonly string[]).includes(next)) return { ok: false, error: "Choose a status." };
  let status = next as LeadStatus;
  const supabase = await createClient();
  const update = (st: LeadStatus) => supabase.from("sales_leads").update({ status: st, updated_at: new Date().toISOString() }).eq("id", id).eq("sales_id", me.id).select("id").maybeSingle();
  let { data, error } = await update(status);
  if (error && interestedRefused(error.message, status)) {
    setupPending("The Interested status needs migration 0086 — leads are saved as On process until it's run.");
    status = "on_process";
    ({ data, error } = await update(status));
  }
  if (error) return { ok: false, error: saveFailed(error.message) };
  if (!data) return { ok: false, error: "Lead not found." };
  await supabase.from("sales_lead_updates").insert({ lead_id: id, sales_id: me.id, status, note: "Changed from the list" });
  afterWrite();
  revalidatePath(`/sales/leads/${id}`);
  return { ok: true, status };
}
