import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { notifyUser } from "@/lib/admin/notify";
import { fmtForProfile } from "@/lib/profile-currency";
import { franchiseEarnersFor } from "@/lib/franchise";
import { countryName } from "@/lib/geo-regions";
import type { FranchiseKind, ReferralItemType } from "@brandgills/shared";

// Multi-level Sales Team commission (admin-configured):
//   level 0 — the member who made the sale earns their direct %
//   level 1 — their sponsor earns override_pcts[0] of the sale amount
//   level 2 — the sponsor's sponsor earns override_pcts[1] … and so on,
//   for as many levels as the admin has configured.
// So with two levels, when D (sponsored by C, sponsored by B, sponsored by A)
// sells: D gets direct, C gets L1, B gets L2 and A gets nothing.
// Rows start "pending" and go through approve → paid, except sales paid
// through a verified online payment, which start "approved".
// Franchise Partners (lib/franchise.ts) of the seller's state and country
// also earn their % of the sale: rows with franchise_kind set, level 1.

export interface SaleInput {
  salesId: string;
  customerId?: string | null;
  customerName?: string | null;
  source: "platform" | "onsite";
  itemType: ReferralItemType;
  itemLabel: string;
  /** INR. */
  saleAmount: number;
  /** Explicit direct % for this sale; otherwise the member's rate, then the default. */
  commissionPct?: number | null;
  createdBy?: string | null;
  /** Stored on the direct sale row (e.g. a member-reported on-site sale reference). */
  note?: string | null;
  /** The customer's payment is already verified (e.g. Razorpay): commissions start approved, not pending. */
  paymentVerified?: boolean;
}

export interface RecordedSale {
  error?: string;
  saleId?: string;
  directCommission?: number;
  overrides: { salesId: string; level: number; amount: number }[];
  franchise?: { salesId: string; kind: FranchiseKind; amount: number }[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export async function recordSaleWithOverrides(input: SaleInput): Promise<RecordedSale> {
  const service = createAdminClient();
  const settings = await getPlatformSettings();

  const { data: seller } = await service
    .from("profiles")
    .select("id, account_type, full_name, business_name, sales_commission_pct, referred_by, country, metadata")
    .eq("id", input.salesId)
    .maybeSingle();
  if (!seller || seller.account_type !== "sales") return { error: "Not a sales team member.", overrides: [] };

  const directPct = Number(input.commissionPct ?? seller.sales_commission_pct ?? settings.sales.default_commission_pct);
  const directCommission = round2((input.saleAmount * directPct) / 100);
  // A verified payment needs no manual review: the commission is confirmed straight away.
  const initial = input.paymentVerified
    ? { status: "approved" as const, approved_at: new Date().toISOString() }
    : { status: "pending" as const };
  const stateText = input.paymentVerified ? "added to your earnings" : "pending approval";

  const { data: base, error } = await service
    .from("referral_sales")
    .insert({
      sales_id: seller.id,
      customer_id: input.customerId ?? null,
      customer_name: input.customerName ?? null,
      source: input.source,
      item_type: input.itemType,
      item_label: input.itemLabel,
      sale_amount: input.saleAmount,
      commission_pct: directPct,
      commission_amount: directCommission,
      level: 0,
      ...initial,
      note: input.note ?? null,
      created_by: input.createdBy ?? null,
    })
    .select("id")
    .single();
  if (error) return { error: error.message, overrides: [] };

  // Walk up the sponsor chain, one configured level at a time.
  const sellerName = seller.full_name || seller.business_name || "a team member";
  const overrides: RecordedSale["overrides"] = [];
  const seen = new Set<string>([seller.id]);
  let uplineId: string | null = seller.referred_by;

  for (let i = 0; i < settings.sales.override_pcts.length; i++) {
    if (!uplineId || seen.has(uplineId)) break;
    seen.add(uplineId);
    const { data: upline } = await service.from("profiles").select("id, account_type, status, referred_by").eq("id", uplineId).maybeSingle();
    if (!upline || upline.account_type !== "sales") break;

    const pct = Number(settings.sales.override_pcts[i] ?? 0);
    const level = i + 1;
    // Inactive (suspended/deactivated) sponsors don't earn, but the chain
    // still counts their level so everyone above keeps their normal depth.
    if (pct > 0 && upline.status === "active") {
      const amount = round2((input.saleAmount * pct) / 100);
      const { error: overrideError } = await service.from("referral_sales").insert({
        sales_id: upline.id,
        customer_id: input.customerId ?? null,
        customer_name: input.customerName ?? null,
        source: input.source,
        item_type: input.itemType,
        item_label: `${input.itemLabel} — Team Sales (Level ${level}, sold by ${sellerName})`,
        sale_amount: input.saleAmount,
        commission_pct: pct,
        commission_amount: amount,
        level,
        ...initial,
        source_sale_id: base.id,
        earned_from_id: seller.id,
        created_by: input.createdBy ?? null,
      });
      if (!overrideError) {
        overrides.push({ salesId: upline.id, level, amount });
        await notifyUser(upline.id, {
          category: "payment",
          title: `Team commission earned (Level ${level})`,
          sub: `${sellerName} made a sale — ${await fmtForProfile(upline.id, amount)} ${stateText}.`,
          link: "/sales/dashboard",
        });
      }
    }
    uplineId = upline.referred_by;
  }

  // State / Country Franchise Partners of the seller's area earn their % too (on top of the above).
  const franchise: RecordedSale["franchise"] = [];
  for (const partner of await franchiseEarnersFor(seller)) {
    const amount = round2((input.saleAmount * partner.commission_pct) / 100);
    const where = partner.kind === "state" && partner.state ? partner.state : countryName(partner.country);
    const { error: franchiseError } = await service.from("referral_sales").insert({
      sales_id: partner.profile_id,
      customer_id: input.customerId ?? null,
      customer_name: input.customerName ?? null,
      source: input.source,
      item_type: input.itemType,
      item_label: `${input.itemLabel} — ${partner.kind === "state" ? "State" : "Country"} Franchise (${where}, sold by ${sellerName})`,
      sale_amount: input.saleAmount,
      commission_pct: partner.commission_pct,
      commission_amount: amount,
      level: 1,
      franchise_kind: partner.kind,
      ...initial,
      source_sale_id: base.id,
      earned_from_id: seller.id,
      created_by: input.createdBy ?? null,
    });
    if (franchiseError) continue;
    franchise.push({ salesId: partner.profile_id, kind: partner.kind, amount });
    await notifyUser(partner.profile_id, {
      category: "payment",
      title: `Franchise commission earned (${where})`,
      sub: `${sellerName} made a sale — ${await fmtForProfile(partner.profile_id, amount)} ${stateText}.`,
      link: "/sales/commissions",
    });
  }

  await notifyUser(seller.id, {
    category: "payment",
    title: "New sale recorded",
    sub: `${input.itemLabel} — commission ${await fmtForProfile(seller.id, directCommission)} ${stateText}.`,
    link: "/sales/dashboard",
  });

  return { saleId: base.id, directCommission, overrides, franchise };
}

/** True if making `sponsorId` the sponsor of `memberId` would create a loop. */
export async function wouldCreateSponsorLoop(memberId: string, sponsorId: string): Promise<boolean> {
  if (memberId === sponsorId) return true;
  const service = createAdminClient();
  const seen = new Set<string>();
  let current: string | null = sponsorId;
  while (current && !seen.has(current)) {
    if (current === memberId) return true;
    seen.add(current);
    const res: { data: { referred_by: string | null } | null } = await service.from("profiles").select("referred_by").eq("id", current).maybeSingle();
    current = res.data?.referred_by ?? null;
  }
  return false;
}
