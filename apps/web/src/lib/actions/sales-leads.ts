"use server";

import { revalidatePath } from "next/cache";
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

/** "Interested" needs migration 0086; say so plainly instead of the database's check message. */
const statusError = (message: string | undefined, status: string) =>
  status === "interested" && /status_check|violates check constraint/i.test(message ?? "") ? "The Interested status needs migration 0086 — run it in Supabase first." : null;

const afterWrite = () => {
  revalidatePath("/sales/leads");
  revalidatePath("/sales/customers");
};

export async function createLead(_prev: LeadActionState, fd: FormData): Promise<LeadActionState> {
  const me = await requireRole("sales");
  const d = readDetails(fd);
  if ("error" in d) return { error: d.error };
  const status = readStatus(fd) ?? "on_process";
  const note = text(fd, "status_note", 1000);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sales_leads")
    .insert({ ...d.values, sales_id: me.id, status, status_note: note || null })
    .select("id")
    .single();
  if (error || !data) return { error: statusError(error?.message, status) ?? (/sales_leads/.test(error?.message ?? "") ? "My Leads needs migration 0073 — run it in Supabase first." : (error?.message ?? "Couldn't save the lead.")) };
  await supabase.from("sales_lead_updates").insert({ lead_id: data.id, sales_id: me.id, status, note: note || null });
  afterWrite();
  return { success: "Lead added." };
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
  if (error) return { error: error.message };
  afterWrite();
  revalidatePath(`/sales/leads/${id}`);
  return { success: "Details saved." };
}

/** Moves a lead to a new status and keeps the comment (what the client said) in its history. */
export async function setLeadStatus(id: string, _prev: LeadActionState, fd: FormData): Promise<LeadActionState> {
  const me = await requireRole("sales");
  const status = readStatus(fd);
  if (!status) return { error: "Choose a status." };
  const note = text(fd, "status_note", 1000);
  if (!note) return { error: "Write a short comment: what did the client say?" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sales_leads")
    .update({ status, status_note: note, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("sales_id", me.id)
    .select("id")
    .maybeSingle();
  if (error) return { error: statusError(error.message, status) ?? error.message };
  if (!data) return { error: "Lead not found." };
  await supabase.from("sales_lead_updates").insert({ lead_id: id, sales_id: me.id, status, note });
  afterWrite();
  revalidatePath(`/sales/leads/${id}`);
  return { success: "Status updated." };
}

export async function deleteLead(id: string, _prev: LeadActionState, _fd: FormData): Promise<LeadActionState> {
  const me = await requireRole("sales");
  const supabase = await createClient();
  const { error } = await supabase.from("sales_leads").delete().eq("id", id).eq("sales_id", me.id);
  if (error) return { error: error.message };
  afterWrite();
  return { success: "Lead deleted." };
}
