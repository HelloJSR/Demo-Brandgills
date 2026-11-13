import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Sales Team → My Leads (migration 0073). A lead is someone a member is still
// talking to. When it matches an account the member referred (same mobile
// number, e-mail or business name) it follows that account: once the account
// has bought, the lead turns Paid on its own, and My Clients shows its status.

export const LEAD_STATUSES = ["interested", "on_process", "paid", "not_interested"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_META: Record<LeadStatus, { label: string; tone: string }> = {
  interested: { label: "Interested", tone: "info" },
  on_process: { label: "On process", tone: "warning" },
  paid: { label: "Paid", tone: "success" },
  not_interested: { label: "Not interested", tone: "neutral" },
};

export interface SalesLead {
  id: string;
  sales_id: string;
  business_name: string;
  contact_name: string;
  phone: string;
  email: string | null;
  address: string | null;
  /** ISO country code, and the state / emirate / province and city in that country. */
  country: string | null;
  state: string | null;
  city: string | null;
  social_url: string | null;
  website: string | null;
  requirements: string | null;
  status: LeadStatus;
  status_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeadUpdate {
  id: string;
  lead_id: string;
  status: LeadStatus;
  note: string | null;
  auto: boolean;
  created_at: string;
}

/** The account a lead was matched with, and whether it has bought. */
export interface LeadMatch {
  customerId: string;
  name: string;
  purchases: number;
}

export interface LeadsResult {
  leads: SalesLead[];
  /** Lead id → the referred account it matches. */
  matches: Map<string, LeadMatch>;
  /** Referred account id → the lead it matches (for the My Clients list). */
  byCustomer: Map<string, SalesLead>;
  /** Migration 0073 has not been run yet. */
  missingTable: boolean;
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
/** The last 9 digits: the same number written with or without a country code or leading zero. */
const phoneKey = (s: string | null | undefined) => {
  const d = (s ?? "").replace(/\D+/g, "");
  return d.length >= 7 ? d.slice(-9) : "";
};
const isMissingTable = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /sales_leads/.test(e.message ?? ""));

/**
 * The member's leads, each checked against the accounts they referred. A lead
 * whose account has bought is saved as Paid here, with a note in its history.
 * `purchasesOf` is the number of confirmed purchases per referred account id.
 */
export async function getLeads(salesId: string, purchasesOf: Map<string, number>): Promise<LeadsResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("sales_leads").select("*").eq("sales_id", salesId).order("created_at", { ascending: false }).limit(2000);
  if (error) return { leads: [], matches: new Map(), byCustomer: new Map(), missingTable: isMissingTable(error) };
  const leads = (data ?? []) as SalesLead[];
  const matches = new Map<string, LeadMatch>();
  const byCustomer = new Map<string, SalesLead>();
  if (leads.length === 0) return { leads, matches, byCustomer, missingTable: false };

  // Accounts this member referred (service role: contact details never reach the page).
  const admin = createAdminClient();
  const { data: refRows } = await admin
    .from("profiles")
    .select("id, full_name, business_name, username, mobile")
    .eq("referred_by", salesId)
    .neq("account_type", "sales")
    .limit(5000);
  const referred = (refRows ?? []) as { id: string; full_name: string | null; business_name: string | null; username: string | null; mobile: string | null }[];

  // E-mails live in auth.users; the lookup function is optional (matching still works without it).
  const emails = [...new Set(leads.map((l) => (l.email ?? "").trim().toLowerCase()).filter(Boolean))];
  const idByEmail = new Map<string, string>();
  if (emails.length && referred.length) {
    const { data: found } = await admin.rpc("find_profiles_by_email", { p_emails: emails });
    for (const r of (found ?? []) as { profile_id: string; email: string }[]) idByEmail.set(r.email, r.profile_id);
  }

  const byPhone = new Map<string, (typeof referred)[number]>();
  const byName = new Map<string, (typeof referred)[number]>();
  const byId = new Map(referred.map((r) => [r.id, r]));
  for (const r of referred) {
    const p = phoneKey(r.mobile);
    if (p) byPhone.set(p, r);
    for (const n of [r.business_name, r.full_name]) if (norm(n)) byName.set(norm(n), r);
  }

  for (const lead of leads) {
    const hit =
      (idByEmail.get((lead.email ?? "").trim().toLowerCase()) ? byId.get(idByEmail.get((lead.email ?? "").trim().toLowerCase())!) : undefined) ??
      (phoneKey(lead.phone) ? byPhone.get(phoneKey(lead.phone)) : undefined) ??
      (norm(lead.business_name) ? byName.get(norm(lead.business_name)) : undefined);
    if (!hit || byCustomer.has(hit.id)) continue;
    matches.set(lead.id, { customerId: hit.id, name: hit.business_name || hit.full_name || hit.username || "Client", purchases: purchasesOf.get(hit.id) ?? 0 });
    byCustomer.set(hit.id, lead);
  }

  // Matched and bought → Paid, saved so every list agrees.
  const toPaid = leads.filter((l) => l.status !== "paid" && (matches.get(l.id)?.purchases ?? 0) > 0);
  if (toPaid.length) {
    const note = "Marked paid automatically: this client bought through your referral.";
    const now = new Date().toISOString();
    const ids = toPaid.map((l) => l.id);
    const { error: upErr } = await supabase.from("sales_leads").update({ status: "paid", status_note: note, updated_at: now }).in("id", ids);
    if (!upErr) {
      await supabase.from("sales_lead_updates").insert(toPaid.map((l) => ({ lead_id: l.id, sales_id: salesId, status: "paid", note, auto: true })));
      for (const l of toPaid) {
        l.status = "paid";
        l.status_note = note;
        l.updated_at = now;
      }
    }
  }
  return { leads, matches, byCustomer, missingTable: false };
}

export async function getLead(salesId: string, id: string): Promise<{ lead: SalesLead | null; updates: LeadUpdate[] }> {
  const supabase = await createClient();
  const [{ data: lead }, { data: updates }] = await Promise.all([
    supabase.from("sales_leads").select("*").eq("id", id).eq("sales_id", salesId).maybeSingle(),
    supabase.from("sales_lead_updates").select("id, lead_id, status, note, auto, created_at").eq("lead_id", id).eq("sales_id", salesId).order("created_at", { ascending: false }).limit(200),
  ]);
  return { lead: (lead as SalesLead | null) ?? null, updates: (updates ?? []) as LeadUpdate[] };
}
