import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { STATES_BY_COUNTRY, countryName } from "@/lib/geo-regions";
import { FRANCHISE_LABEL, type FranchiseKind } from "@brandgills/shared";

// State and Country Franchise Partners (migration 0080). A partner keeps their
// own sales commission and also earns their franchise % on every sale made by
// the other sales members based in their state or country. The commission rows
// themselves are written by recordSaleWithOverrides (lib/sales-commission.ts).

export interface FranchisePartner {
  id: string;
  profile_id: string;
  kind: FranchiseKind;
  country: string;
  state: string | null;
  commission_pct: number;
  created_at: string;
  updated_at: string;
}

/** "Maharashtra, India" or "India". */
export const franchiseArea = (p: Pick<FranchisePartner, "kind" | "country" | "state">) =>
  p.kind === "state" && p.state ? `${p.state}, ${countryName(p.country)}` : countryName(p.country);

/** "State Franchise Partner · Maharashtra" */
export const franchiseTitle = (p: Pick<FranchisePartner, "kind" | "country" | "state">) =>
  `${FRANCHISE_LABEL[p.kind]} · ${p.kind === "state" && p.state ? p.state : countryName(p.country)}`;

const missingTable = (msg: string) => /franchise_partners|franchise_kind/.test(msg) && /does not exist|schema cache|could not find/i.test(msg);
export const FRANCHISE_MIGRATION_HINT = "Franchise Partners need migration 0080_franchise_partners.sql in Supabase.";

/** Every franchise partner (admin pages). Empty until migration 0080 is run. */
export async function listFranchisePartners(kind?: FranchiseKind): Promise<{ rows: FranchisePartner[]; missing: boolean }> {
  let q = createAdminClient().from("franchise_partners").select("*").order("created_at");
  if (kind) q = q.eq("kind", kind);
  const { data, error } = await q;
  if (error) return { rows: [], missing: missingTable(error.message) };
  return { rows: ((data ?? []) as FranchisePartner[]).map((r) => ({ ...r, commission_pct: Number(r.commission_pct) })), missing: false };
}

/** What the Role section of a sales member form needs: who holds which area, and where every member is based. */
export async function franchiseFormData() {
  const service = createAdminClient();
  const [{ rows, missing }, { data: people }] = await Promise.all([
    listFranchisePartners(),
    service.from("profiles").select("id, full_name, business_name, username, country, metadata").eq("account_type", "sales").limit(10000),
  ]);
  type P = { id: string; full_name: string | null; business_name: string | null; username: string | null; country: string | null; metadata: Record<string, unknown> | null };
  const list = (people ?? []) as P[];
  const nameOf = new Map(list.map((p) => [p.id, p.full_name || p.business_name || p.username || "A sales member"]));
  return {
    missing,
    holders: rows.map((r) => ({ profileId: r.profile_id, name: nameOf.get(r.profile_id) ?? "A sales member", kind: r.kind, country: r.country, state: r.state, pct: r.commission_pct })),
    members: list.map((p) => ({ id: p.id, country: p.country, state: typeof p.metadata?.state === "string" ? p.metadata.state : null })),
  };
}

/** This member's franchise role, if they have one. */
export async function franchiseRoleOf(profileId: string): Promise<FranchisePartner | null> {
  const { data, error } = await createAdminClient().from("franchise_partners").select("*").eq("profile_id", profileId).maybeSingle();
  if (error || !data) return null;
  return { ...(data as FranchisePartner), commission_pct: Number(data.commission_pct) };
}

export type FranchiseInput = { kind: null } | { kind: FranchiseKind; country: string; state: string | null; pct: number };

/** Reads the Role section of a sales member form (FranchiseRoleFields). Null when the form has no Role section. */
export function parseFranchiseForm(formData: FormData): FranchiseInput | { error: string } | null {
  if (!formData.has("franchise_role")) return null;
  const role = String(formData.get("franchise_role") ?? "");
  if (role !== "state" && role !== "country") return { kind: null };
  const country = String(formData.get("franchise_country") ?? "").trim().toUpperCase();
  const state = String(formData.get("franchise_state") ?? "").trim();
  const pctRaw = String(formData.get("franchise_pct") ?? "").trim();
  if (!/^[A-Z]{2}$/.test(country)) return { error: `Choose the country the ${FRANCHISE_LABEL[role]} covers.` };
  if (role === "state") {
    const states = STATES_BY_COUNTRY[country] ?? [];
    if (!state) return { error: "Choose the state the State Franchise Partner covers." };
    if (states.length && !states.includes(state)) return { error: `${state} isn't a state of ${countryName(country)}.` };
  }
  const pct = Number(pctRaw);
  if (!/^\d+(\.\d{1,2})?$/.test(pctRaw) || !(pct > 0 && pct <= 100)) return { error: "Franchise commission must be between 0.01% and 100%, with up to 2 decimals." };
  return { kind: role, country, state: role === "state" ? state : null, pct };
}

/**
 * Gives a member their franchise role (or takes it away with kind null). An area has one
 * partner: whoever had it loses the role (they stay a sales member; what they earned stays theirs).
 */
export async function saveFranchiseRole(
  userId: string,
  input: FranchiseInput,
  adminId: string,
): Promise<{ error: string } | { before: FranchisePartner | null; replaced: FranchisePartner | null }> {
  const service = createAdminClient();
  const { data: current, error: readError } = await service.from("franchise_partners").select("*").eq("profile_id", userId).maybeSingle();
  if (readError) return { error: missingTable(readError.message) ? FRANCHISE_MIGRATION_HINT : readError.message };
  const before = (current as FranchisePartner | null) ?? null;

  if (!input.kind) {
    if (before) {
      const { error } = await service.from("franchise_partners").delete().eq("id", before.id);
      if (error) return { error: error.message };
    }
    return { before, replaced: null };
  }

  let areaQuery = service.from("franchise_partners").select("*").eq("kind", input.kind).eq("country", input.country).neq("profile_id", userId);
  areaQuery = input.state ? areaQuery.eq("state", input.state) : areaQuery.is("state", null);
  const { data: holder } = await areaQuery.maybeSingle();
  const replaced = (holder as FranchisePartner | null) ?? null;
  if (replaced) {
    const { error } = await service.from("franchise_partners").delete().eq("id", replaced.id);
    if (error) return { error: error.message };
  }

  const row = { kind: input.kind, country: input.country, state: input.state, commission_pct: input.pct, updated_at: new Date().toISOString() };
  const { error } = before
    ? await service.from("franchise_partners").update(row).eq("id", before.id)
    : await service.from("franchise_partners").insert({ ...row, profile_id: userId, created_by: adminId });
  if (error) return { error: error.code === "23505" ? "Someone else just took this area — reload and try again." : error.message };
  return { before, replaced };
}

/**
 * Who earns franchise commission on a sale by this seller: the State Franchise Partner of the
 * seller's state and the Country Franchise Partner of their country (both, when there are both).
 * Never the seller themselves, and only partners whose sales account is active.
 */
export async function franchiseEarnersFor(seller: { id: string; country: string | null; metadata: Record<string, unknown> | null }): Promise<FranchisePartner[]> {
  const country = (seller.country ?? "").toUpperCase();
  if (!country) return [];
  const state = typeof seller.metadata?.state === "string" ? seller.metadata.state.trim() : "";
  const service = createAdminClient();
  const { data, error } = await service.from("franchise_partners").select("*").eq("country", country).neq("profile_id", seller.id);
  if (error || !data?.length) return [];
  const partners = (data as FranchisePartner[]).filter((p) => p.kind === "country" || (!!state && p.state === state));
  if (!partners.length) return [];
  const { data: people } = await service.from("profiles").select("id").in("id", partners.map((p) => p.profile_id)).eq("account_type", "sales").eq("status", "active");
  const active = new Set((people ?? []).map((p) => p.id as string));
  return partners.filter((p) => active.has(p.profile_id)).map((p) => ({ ...p, commission_pct: Number(p.commission_pct) }));
}
