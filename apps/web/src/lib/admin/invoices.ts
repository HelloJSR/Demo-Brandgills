import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { LocationScope } from "@/lib/admin/location";
import { OWNER_JOIN, geoCols, geoWhere } from "@/lib/admin/geo-scope";

// Platform invoices (what BrandGills itself sells): credit packs,
// memberships, and the commission withheld from creator payouts. Built from
// the existing ledgers — no separate invoice table — so the number is stable
// (derived from the source row id and date).

export type InvoiceKind = "credits" | "membership" | "commission";
export const INVOICE_KINDS: InvoiceKind[] = ["credits", "membership", "commission"];
export const INVOICE_KIND_LABEL: Record<InvoiceKind, string> = { credits: "Credit pack", membership: "Membership", commission: "Platform commission" };
const PREFIX: Record<InvoiceKind, string> = { credits: "CR", membership: "MS", commission: "CM" };

export interface PlatformInvoice {
  /** "<kind>-<source row id>" — the route key. */
  key: string;
  kind: InvoiceKind;
  number: string;
  profileId: string;
  date: string;
  description: string;
  /** Tax-inclusive amount, INR. */
  grossInr: number;
}

export function invoiceNo(kind: InvoiceKind, id: string, date: string): string {
  const d = new Date(date);
  return `BG-${PREFIX[kind]}-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}-${id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

/** Inclusive tax split. */
export function taxSplit(grossInr: number, taxPct: number) {
  const net = taxPct > 0 ? grossInr / (1 + taxPct / 100) : grossInr;
  return { net, tax: grossInr - net };
}

type Range = { fromIso: string | null; toIso: string | null };
const LIMIT = 500;

export async function getPlatformInvoices(range: Range, kind?: InvoiceKind | null, geo: LocationScope = { location: null, country: null, ids: null }): Promise<PlatformInvoice[]> {
  const supabase = await createClient();
  const within = <T extends { gte: (c: string, v: string) => T; lte: (c: string, v: string) => T }>(q: T): T => {
    let out = q;
    if (range.fromIso) out = out.gte("created_at", range.fromIso);
    if (range.toIso) out = out.lte("created_at", range.toIso);
    return out;
  };
  const want = (k: InvoiceKind) => !kind || kind === k;
  const [credits, memberships, commissions] = await Promise.all([
    want("credits")
      ? geoWhere(within(supabase.from("credit_transactions").select(geoCols("id, profile_id, description, price_inr, created_at", OWNER_JOIN, geo)).eq("type", "credit_purchase")).order("created_at", { ascending: false }).limit(LIMIT), geo, "profiles.country", "profile_id")
      : Promise.resolve({ data: [] }),
    want("membership")
      ? geoWhere(within(supabase.from("membership_subscriptions").select(geoCols("id, profile_id, plan_name, price_inr, created_at, expires_at", OWNER_JOIN, geo)).gt("price_inr", 0)).order("created_at", { ascending: false }).limit(LIMIT), geo, "profiles.country", "profile_id")
      : Promise.resolve({ data: [] }),
    want("commission")
      ? geoWhere(within(supabase.from("wallet_transactions").select(geoCols("id, profile_id, description, platform_fee, created_at", OWNER_JOIN, geo)).eq("type", "collaboration_payout").gt("platform_fee", 0)).order("created_at", { ascending: false }).limit(LIMIT), geo, "profiles.country", "profile_id")
      : Promise.resolve({ data: [] }),
  ]);

  const out: PlatformInvoice[] = [];
  for (const r of (credits.data ?? []) as { id: string; profile_id: string; description: string; price_inr: number | null; created_at: string }[]) {
    if (!r.price_inr) continue;
    out.push({ key: `credits-${r.id}`, kind: "credits", number: invoiceNo("credits", r.id, r.created_at), profileId: r.profile_id, date: r.created_at, description: r.description, grossInr: Number(r.price_inr) });
  }
  for (const r of (memberships.data ?? []) as { id: string; profile_id: string; plan_name: string; price_inr: number; created_at: string; expires_at: string }[]) {
    out.push({
      key: `membership-${r.id}`,
      kind: "membership",
      number: invoiceNo("membership", r.id, r.created_at),
      profileId: r.profile_id,
      date: r.created_at,
      description: `${r.plan_name} membership (until ${new Date(r.expires_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })})`,
      grossInr: Number(r.price_inr),
    });
  }
  for (const r of (commissions.data ?? []) as { id: string; profile_id: string; description: string; platform_fee: number; created_at: string }[]) {
    out.push({
      key: `commission-${r.id}`,
      kind: "commission",
      number: invoiceNo("commission", r.id, r.created_at),
      profileId: r.profile_id,
      date: r.created_at,
      description: `Platform service fee — ${r.description}`,
      grossInr: Number(r.platform_fee),
    });
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : -1));
}

export async function getPlatformInvoice(key: string): Promise<PlatformInvoice | null> {
  const m = /^(credits|membership|commission)-([0-9a-f-]{36})$/.exec(key);
  if (!m) return null;
  const kind = m[1] as InvoiceKind;
  const id = m[2];
  const supabase = await createClient();
  if (kind === "credits") {
    const { data: r } = await supabase.from("credit_transactions").select("id, profile_id, description, price_inr, created_at").eq("id", id).eq("type", "credit_purchase").maybeSingle();
    return r?.price_inr ? { key, kind, number: invoiceNo(kind, r.id, r.created_at), profileId: r.profile_id, date: r.created_at, description: r.description, grossInr: Number(r.price_inr) } : null;
  }
  if (kind === "membership") {
    const { data: r } = await supabase.from("membership_subscriptions").select("id, profile_id, plan_name, price_inr, created_at, expires_at").eq("id", id).maybeSingle();
    return r
      ? {
          key,
          kind,
          number: invoiceNo(kind, r.id, r.created_at),
          profileId: r.profile_id,
          date: r.created_at,
          description: `${r.plan_name} membership (until ${new Date(r.expires_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })})`,
          grossInr: Number(r.price_inr),
        }
      : null;
  }
  const { data: r } = await supabase.from("wallet_transactions").select("id, profile_id, description, platform_fee, created_at").eq("id", id).eq("type", "collaboration_payout").maybeSingle();
  return r?.platform_fee ? { key, kind, number: invoiceNo(kind, r.id, r.created_at), profileId: r.profile_id, date: r.created_at, description: `Platform service fee — ${r.description}`, grossInr: Number(r.platform_fee) } : null;
}

// ---------------------------------------------------------------------------
// Refunds: money back to a wallet (escrow refunds, admin refunds, reversed
// withdrawals) and credits refunded for failed AI generations.
// ---------------------------------------------------------------------------
export interface RefundRow {
  id: string;
  ledger: "wallet" | "credits";
  type: string;
  profileId: string;
  description: string;
  amount: number;
  collaborationId: string | null;
  date: string;
}

export async function getRefunds(range: Range, geo: LocationScope = { location: null, country: null, ids: null }): Promise<RefundRow[]> {
  const supabase = await createClient();
  const within = <T extends { gte: (c: string, v: string) => T; lte: (c: string, v: string) => T }>(q: T): T => {
    let out = q;
    if (range.fromIso) out = out.gte("created_at", range.fromIso);
    if (range.toIso) out = out.lte("created_at", range.toIso);
    return out;
  };
  const [{ data: wallet }, { data: credits }] = await Promise.all([
    geoWhere(
      within(supabase.from("wallet_transactions").select(geoCols("id, profile_id, type, description, amount, collaboration_id, created_at", OWNER_JOIN, geo)).in("type", ["refund", "escrow_refund", "withdrawal_reversal"]))
        .order("created_at", { ascending: false })
        .limit(LIMIT),
      geo,
      "profiles.country",
      "profile_id",
    ),
    geoWhere(within(supabase.from("credit_transactions").select(geoCols("id, profile_id, type, description, amount, created_at", OWNER_JOIN, geo)).eq("type", "ai_refund")).order("created_at", { ascending: false }).limit(LIMIT), geo, "profiles.country", "profile_id"),
  ]);
  const rows: RefundRow[] = [
    ...((wallet ?? []) as { id: string; profile_id: string; type: string; description: string; amount: number; collaboration_id: string | null; created_at: string }[]).map((r) => ({
      id: r.id,
      ledger: "wallet" as const,
      type: r.type,
      profileId: r.profile_id,
      description: r.description,
      amount: Number(r.amount),
      collaborationId: r.collaboration_id,
      date: r.created_at,
    })),
    ...((credits ?? []) as { id: string; profile_id: string; type: string; description: string; amount: number; created_at: string }[]).map((r) => ({
      id: r.id,
      ledger: "credits" as const,
      type: r.type,
      profileId: r.profile_id,
      description: r.description,
      amount: Number(r.amount),
      collaborationId: null,
      date: r.created_at,
    })),
  ];
  return rows.sort((a, b) => (a.date < b.date ? 1 : -1));
}
