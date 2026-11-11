import { requireRole } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { Icon } from "@/components/icons/Icon";
import { displayName } from "@/lib/admin/data";
import { toAdmin } from "@/lib/format";
import { STATES_BY_COUNTRY, countryName } from "@/lib/geo-regions";
import { getPlatformSettings } from "@/lib/platform-settings";
import { franchiseFormData, listFranchisePartners } from "@/lib/franchise";
import { FranchiseDashboard, type FranchiseArea, type FranchiseRow } from "@/components/admin/FranchiseDashboard";
import { adminCanAccess, type FranchiseKind } from "@brandgills/shared";

type Search = { saved?: string };
type Member = { id: string; full_name: string | null; business_name: string | null; username: string | null; status: string; country: string | null; metadata: Record<string, unknown> | null; sales_commission_pct: number | null };
type SaleRow = { sales_id: string; sale_amount: number; commission_amount: number; level: number; franchise_kind: string | null; status: string; created_at: string };
const LIVE = ["pending", "approved", "paid"];
const DAY = 86_400_000;
const WEEKS = 26;

/** Admin → User Management → State / Country Franchise Partners (FranchiseDashboard draws it). */
export async function FranchisePartnersPage({ kind, searchParams }: { kind: FranchiseKind; searchParams: Promise<Search> }) {
  const params = await searchParams;
  const me = await requireRole("admin");
  const canEdit = adminCanAccess(me.admin_role ?? null, "/admin/sales");
  const service = createAdminClient();
  const now = new Date();
  const nowMs = now.getTime();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  // Weeks start on Monday; the chart shows the last 26 of them.
  const weekStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7)));
  const firstWeek = weekStart.getTime() - (WEEKS - 1) * 7 * DAY;

  const [{ rows: partners, missing }, settings, { data: people }, { data: monthSales }, { data: franchiseRows }, { data: targets }, form] = await Promise.all([
    listFranchisePartners(kind),
    getPlatformSettings(),
    service.from("profiles").select("id, full_name, business_name, username, status, country, metadata, sales_commission_pct").eq("account_type", "sales").limit(10000),
    service.from("referral_sales").select("sales_id, sale_amount, commission_amount, level, franchise_kind, status, created_at").gte("created_at", monthStart).in("status", LIVE).limit(20000),
    service.from("referral_sales").select("sales_id, sale_amount, commission_amount, level, franchise_kind, status, created_at").eq("franchise_kind", kind).in("status", LIVE).limit(20000),
    service.from("sales_targets").select("sales_id, target_amount, banner_url, note").eq("period_start", monthStart.slice(0, 10)),
    franchiseFormData(),
  ]);

  const members = (people ?? []) as Member[];
  const memberById = new Map(members.map((m) => [m.id, m]));
  const stateOf = (m: Member) => (typeof m.metadata?.state === "string" ? m.metadata.state : null);
  const month = (monthSales ?? []) as SaleRow[];
  const earned = missing ? [] : ((franchiseRows ?? []) as SaleRow[]);
  const targetOf = new Map(((targets ?? []) as { sales_id: string; target_amount: number; banner_url: string | null; note: string | null }[]).map((t) => [t.sales_id, t]));

  const rows: FranchiseRow[] = partners
    .map((p) => {
      const m = memberById.get(p.profile_id);
      const covered = members.filter((x) => x.id !== p.profile_id && x.country === p.country && (kind === "country" || stateOf(x) === p.state));
      const ids = new Set(covered.map((x) => x.id));
      const mine = earned.filter((s) => s.sales_id === p.profile_id);
      const target = targetOf.get(p.profile_id);
      // The partner's target counts their own sales plus the area's (as on their Targets page).
      const towardTarget = month.filter((s) => s.sales_id === p.profile_id && (s.level === 0 || !!s.franchise_kind)).reduce((a, s) => a + Number(s.sale_amount), 0);
      const targetAmount = target ? Number(target.target_amount) : 0;
      return {
        id: p.id,
        profileId: p.profile_id,
        name: m ? displayName(m) : "Removed account",
        active: m?.status === "active",
        ownPct: Number(m?.sales_commission_pct ?? settings.sales.default_commission_pct),
        country: p.country,
        countryName: countryName(p.country),
        state: p.state,
        area: kind === "state" ? p.state ?? "" : countryName(p.country),
        pct: p.commission_pct,
        covered: covered.length,
        areaSales: toAdmin(month.filter((s) => s.level === 0 && ids.has(s.sales_id)).reduce((a, s) => a + Number(s.sale_amount), 0)),
        monthEarned: toAdmin(mine.filter((s) => s.created_at >= monthStart).reduce((a, s) => a + Number(s.commission_amount), 0)),
        pending: toAdmin(mine.filter((s) => s.status === "pending").reduce((a, s) => a + Number(s.commission_amount), 0)),
        target: target ? { amount: toAdmin(targetAmount), pct: targetAmount > 0 ? Math.round((towardTarget / targetAmount) * 100) : null, image: target.banner_url, note: target.note } : null,
      };
    })
    .sort((a, b) => a.countryName.localeCompare(b.countryName) || a.area.localeCompare(b.area));

  // Every state (or country) where the team works or a partner sits, with who covers it.
  const countries = Array.from(new Set([...members.map((m) => m.country), ...partners.map((p) => p.country)].filter((c): c is string => !!c)));
  const partnerArea = (c: string, s: string | null) => {
    const p = rows.find((r) => r.country === c && (kind === "country" || r.state === s));
    return p ? { name: p.name, pct: p.pct } : null;
  };
  // Coverage lists only the areas where the team works (or a partner sits): covered first.
  const areas: FranchiseArea[] = (
    kind === "state"
      ? countries.flatMap((c) => (STATES_BY_COUNTRY[c] ?? []).map((s) => ({ key: `${c}:${s}`, label: s, sub: countryName(c), members: members.filter((m) => m.country === c && stateOf(m) === s).length, partner: partnerArea(c, s) })))
      : countries.map((c) => ({ key: c, label: countryName(c), sub: `${(STATES_BY_COUNTRY[c] ?? []).length || "—"} states`, members: members.filter((m) => m.country === c).length, partner: partnerArea(c, null) }))
  )
    .filter((a) => a.partner || a.members > 0)
    .sort((a, b) => Number(!!b.partner) - Number(!!a.partner) || b.members - a.members || a.label.localeCompare(b.label));

  // Weekly franchise commission, last 26 weeks.
  const weeks = Array.from({ length: WEEKS }, (_, i) => new Date(firstWeek + i * 7 * DAY).toISOString().slice(0, 10));
  const commission = Array<number>(WEEKS).fill(0);
  for (const s of earned) {
    const i = Math.floor((new Date(s.created_at).getTime() - firstWeek) / (7 * DAY));
    if (i < 0 || i >= WEEKS) continue;
    commission[i] += Number(s.commission_amount);
  }
  // Trends: the last 30 days against the 30 before.
  const windowSum = (fromDays: number, toDays: number, key: "commission_amount" | "sale_amount") =>
    earned
      .filter((s) => {
        const t = new Date(s.created_at).getTime();
        return t >= nowMs - fromDays * DAY && t < nowMs - toDays * DAY;
      })
      .reduce((a, s) => a + Number(s[key]), 0);
  const change = (key: "commission_amount" | "sale_amount") => {
    const last = windowSum(30, 0, key), prev = windowSum(60, 30, key);
    return prev > 0 ? ((last - prev) / prev) * 100 : null;
  };

  return (
    <div>
      {missing && (
        <div className="alert-banner mb-16">
          <Icon name="info" size={15} />
          <span>Run migration 0080_franchise_partners.sql in Supabase to start adding Franchise Partners.</span>
        </div>
      )}
      {!canEdit && (
        <div className="alert-banner mb-16">
          <Icon name="lock" size={15} />
          <span>View only — Finance admins add, change and remove Franchise Partners.</span>
        </div>
      )}
      <FranchiseDashboard
        kind={kind}
        canEdit={canEdit && !missing}
        savedKey={params.saved ?? null}
        rows={rows}
        areas={areas}
        weeks={weeks}
        commission={commission.map((v) => toAdmin(v))}
        change={{ sales: change("sale_amount"), commission: change("commission_amount") }}
        holders={form.holders}
        members={form.members}
        memberOptions={members
          .map((m) => {
            const role = form.holders.find((h) => h.profileId === m.id);
            const state = stateOf(m);
            return { id: m.id, name: displayName(m), country: m.country, state, place: [state, m.country ? countryName(m.country) : ""].filter(Boolean).join(", ") || "No location", role: role ? `${role.kind === "state" ? "State" : "Country"} partner · ${role.state ?? countryName(role.country)}` : null, active: m.status === "active" };
          })
          .sort((a, b) => a.name.localeCompare(b.name))}
      />
    </div>
  );
}
