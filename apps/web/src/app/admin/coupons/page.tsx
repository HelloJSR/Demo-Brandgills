import Link from "next/link";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { createClient } from "@/lib/supabase/server";
import { Icon } from "@/components/icons/Icon";
import { ActionForm } from "@/components/admin/ActionForm";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { DataTable } from "@/components/ui/DataTable";
import { PersonCell } from "@/components/ui/cells";
import { SectionCard, StatusBadge, FilterBar } from "@/components/admin/AdminUi";
import { displayName, getProfilesMap, dateRange } from "@/lib/admin/data";
import { getLocationScope } from "@/lib/admin/location";
import { OWNER_JOIN, geoCols, geoPeople, geoWhere } from "@/lib/admin/geo-scope";
import { fmtDate, nowMs } from "@/lib/format";
import type { Coupon } from "@/lib/coupons";
import { deleteCoupon, setCouponActive } from "./actions";
import { AUDIENCE_OPTIONS } from "./fields";
import { getAdminMoney } from "@/lib/admin/money";

interface Redemption {
  id: string;
  coupon_id: string;
  profile_id: string;
  plan_name: string | null;
  discount_inr: number;
  paid_inr: number;
  created_at: string;
}

const AUDIENCE_LABEL = Object.fromEntries(AUDIENCE_OPTIONS.map((a) => [a.key, a.label]));

function offerText(c: Coupon, fmtAdmin: (inr: number) => string): string {
  if (c.discount_type === "flat") return `${fmtAdmin(Number(c.discount_value))} off`;
  return `${Number(c.discount_value)}% off${c.max_discount_inr ? ` (up to ${fmtAdmin(Number(c.max_discount_inr))})` : ""}`;
}

function statusOf(c: Coupon, now: number): { tone: string; label: string } {
  if (!c.active) return { tone: "neutral", label: "Paused" };
  if (c.expires_at && new Date(c.expires_at).getTime() <= now) return { tone: "danger", label: "Expired" };
  if (c.starts_at && new Date(c.starts_at).getTime() > now) return { tone: "info", label: "Scheduled" };
  if (c.max_redemptions !== null && c.redeemed_count >= c.max_redemptions) return { tone: "warning", label: "Used up" };
  return { tone: "success", label: "Live" };
}

// Admin → Membership Coupons: create discount codes for creators, brands and
// agencies; they enter the code when buying a membership.
type Search = {
  // Recent uses
  from?: string;
  to?: string;
  range?: string;
  member?: string;
  ucoupon?: string;
  // All coupons
  q?: string;
  cfor?: string;
  cplan?: string;
  cstatus?: string;
  ctype?: string;
  cmin?: string;
  cmax?: string;
  cvalid?: string;
  cused?: string;
};

const DAY_MS = 86_400_000;
const pick = (p: Search, keys: (keyof Search)[]) => Object.fromEntries(keys.filter((k) => p[k]).map((k) => [k, p[k] as string]));
// Each table has its own filter form; the other table's filters ride along as hidden fields.
const COUPON_KEYS: (keyof Search)[] = ["q", "cfor", "cplan", "cstatus", "ctype", "cmin", "cmax", "cvalid", "cused"];
const USE_KEYS: (keyof Search)[] = ["from", "to", "range", "member", "ucoupon"];

export default async function AdminCouponsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { fmtAdmin, toAdmin, moneyIcon, ADMIN_CURRENCY_CODE } = await getAdminMoney();
  const params = await searchParams;
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const supabase = await createClient();
  const geo = await getLocationScope();
  const [{ data: coupons }, { data: plans }, { data: redemptions }] = await Promise.all([
    supabase.from("membership_coupons").select("*").order("created_at", { ascending: false }),
    supabase.from("membership_plans").select("id, name"),
    geoWhere(
      supabase.from("membership_coupon_redemptions").select(geoCols("id, coupon_id, profile_id, plan_name, discount_inr, paid_inr, created_at", OWNER_JOIN, geo)).gte("created_at", fromIso ?? "1970-01-01T00:00:00.000Z").lte("created_at", toIso ?? "2100-01-01T00:00:00.000Z").order("created_at", { ascending: false }).limit(200),
      geo,
      "profiles.country",
      "profile_id",
    ),
  ]);
  const list = ((coupons ?? []) as Coupon[]).map((c) => ({ ...c, audiences: c.audiences ?? [], plan_ids: c.plan_ids ?? [] }));
  const planName = new Map(((plans ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name]));
  const allUsed = (redemptions ?? []) as Redemption[];
  const codeOf = new Map(list.map((c) => [c.id, c.code]));
  const people = await getProfilesMap(allUsed.map((r) => r.profile_id));
  const now = nowMs();

  // All coupons: filters (done here, the list is small).
  const q = (params.q ?? "").trim().toLowerCase();
  const min = params.cmin ? Number(params.cmin) : null;
  const max = params.cmax ? Number(params.cmax) : null;
  // Amount-off coupons are compared in the admin's currency, percent-off ones as a percent.
  const discountNumber = (c: Coupon) => (c.discount_type === "flat" ? toAdmin(Number(c.discount_value)) : Number(c.discount_value));
  const shown = list.filter((c) => {
    if (q && !`${c.code} ${c.description ?? ""}`.toLowerCase().includes(q)) return false;
    if (params.cfor && !c.audiences.includes(params.cfor as Coupon["audiences"][number])) return false;
    if (params.cplan === "all" && c.plan_ids.length) return false;
    if (params.cplan && params.cplan !== "all" && c.plan_ids.length && !c.plan_ids.includes(params.cplan)) return false;
    if (params.cstatus && statusOf(c, now).label.toLowerCase().replace(" ", "_") !== params.cstatus) return false;
    if (params.ctype && c.discount_type !== params.ctype) return false;
    if (min !== null && !Number.isNaN(min) && discountNumber(c) < min) return false;
    if (max !== null && !Number.isNaN(max) && discountNumber(c) > max) return false;
    const ends = c.expires_at ? new Date(c.expires_at).getTime() : null;
    const starts = c.starts_at ? new Date(c.starts_at).getTime() : null;
    if (params.cvalid === "now" && ((starts !== null && starts > now) || (ends !== null && ends <= now))) return false;
    if (params.cvalid === "week" && !(ends !== null && ends > now && ends <= now + 7 * DAY_MS)) return false;
    if (params.cvalid === "ended" && !(ends !== null && ends <= now)) return false;
    if (params.cvalid === "upcoming" && !(starts !== null && starts > now)) return false;
    if (params.cvalid === "no_end" && ends !== null) return false;
    if (params.cused === "used" && c.redeemed_count === 0) return false;
    if (params.cused === "never" && c.redeemed_count > 0) return false;
    if (params.cused === "used_up" && !(c.max_redemptions !== null && c.redeemed_count >= c.max_redemptions)) return false;
    return true;
  });

  // Recent uses: member and coupon on top of the dates.
  const member = (params.member ?? "").trim().toLowerCase();
  const used = allUsed.filter((r) => {
    if (params.ucoupon && r.coupon_id !== params.ucoupon) return false;
    if (member) {
      const p = people.get(r.profile_id);
      const hay = `${displayName(p)} ${p?.username ?? ""}`.toLowerCase();
      if (!hay.includes(member)) return false;
    }
    return true;
  });

  return (
    <div>
      <div className="grid grid-4 mb-16">
        <MetricCard label="Coupons" value={list.length} icon="loyalty" note={`${list.filter((c) => statusOf(c, now).label === "Live").length} live`} />
        <MetricCard label="Times used" value={list.reduce((n, c) => n + c.redeemed_count, 0)} icon="users" />
        <MetricCard label="Discount given" value={fmtAdmin(used.reduce((n, r) => n + Number(r.discount_inr), 0))} icon={moneyIcon} note="Last 200 uses" />
        <MetricCard label="Revenue with coupons" value={fmtAdmin(used.reduce((n, r) => n + Number(r.paid_inr), 0))} icon="wallet" note="After discount" />
      </div>

      <div className="adm-list-head">
        <div>
          <h3>Membership Coupons</h3>
          <p>Discount codes for creators, brands and agencies. Members type the code when they buy a plan.</p>
        </div>
        <Link href="/admin/coupons/new" className="btn btn-gold">
          <Icon name="plus" size={15} /> New coupon
        </Link>
      </div>

      <SectionCard title="All coupons" flush>
        <FilterBar
          basePath="/admin/coupons"
          values={pick(params, COUPON_KEYS)}
          hidden={pick(params, USE_KEYS)}
          search={{ placeholder: "Search code or note" }}
          selects={[
            { name: "cfor", label: "For", options: AUDIENCE_OPTIONS.map((a) => ({ value: a.key, label: a.label })) },
            { name: "cplan", label: "Plan", options: [{ value: "all", label: "All plans only" }, ...((plans ?? []) as { id: string; name: string }[]).map((p) => ({ value: p.id, label: p.name }))] },
            {
              name: "cstatus",
              label: "Status",
              options: [
                { value: "live", label: "Live" },
                { value: "scheduled", label: "Scheduled" },
                { value: "expired", label: "Expired" },
                { value: "used_up", label: "Used up" },
                { value: "paused", label: "Paused" },
              ],
            },
            {
              name: "ctype",
              label: "Discount",
              options: [
                { value: "flat", label: `Amount off (${ADMIN_CURRENCY_CODE})` },
                { value: "percent", label: "Percent off" },
              ],
            },
            {
              name: "cvalid",
              label: "Validity",
              options: [
                { value: "now", label: "Valid now" },
                { value: "week", label: "Ends in 7 days" },
                { value: "upcoming", label: "Starts later" },
                { value: "ended", label: "Ended" },
                { value: "no_end", label: "No end date" },
              ],
            },
            {
              name: "cused",
              label: "Usage",
              options: [
                { value: "used", label: "Used at least once" },
                { value: "never", label: "Never used" },
                { value: "used_up", label: "Used up" },
              ],
            },
          ]}
          texts={[
            { name: "cmin", placeholder: `Min ${ADMIN_CURRENCY_CODE} / %`, type: "number" },
            { name: "cmax", placeholder: `Max ${ADMIN_CURRENCY_CODE} / %`, type: "number" },
          ]}
          right={<span className="text-xs text-muted">{shown.length === list.length ? `${list.length} coupon${list.length === 1 ? "" : "s"}` : `${shown.length} of ${list.length} coupon${list.length === 1 ? "" : "s"}`}</span>}
        />
        <DataTable
          rows={shown}
          emptyTitle={list.length ? "No coupon matches these filters" : "No coupons yet"}
          emptyDesc={list.length ? "Change or clear the filters to see more coupons." : "Create a coupon to give creators, brands or agencies a discount on a membership."}
          columns={[
            {
              label: "Code",
              render: (c) => (
                <div>
                  <b style={{ letterSpacing: "0.05em" }}>{c.code}</b>
                  {c.description && <span className="text-xs text-muted" style={{ display: "block" }}>{c.description}</span>}
                </div>
              ),
            },
            { label: "Discount", render: (c) => offerText(c, fmtAdmin), nowrap: true },
            { label: "For", render: (c) => c.audiences.map((a) => AUDIENCE_LABEL[a] ?? a).join(", ") },
            { label: "Plans", render: (c) => (c.plan_ids.length ? c.plan_ids.map((id) => planName.get(id) ?? "Plan").join(", ") : "All plans") },
            { label: "Used", render: (c) => `${c.redeemed_count}${c.max_redemptions !== null ? ` / ${c.max_redemptions}` : ""}`, align: "right" as const, nowrap: true },
            { label: "Valid", render: (c) => (c.starts_at || c.expires_at ? `${c.starts_at ? fmtDate(c.starts_at) : "Now"} → ${c.expires_at ? fmtDate(c.expires_at) : "No end"}` : "Always"), nowrap: true },
            {
              label: "Status",
              render: (c) => {
                const s = statusOf(c, now);
                return <StatusBadge tone={s.tone}>{s.label}</StatusBadge>;
              },
            },
            {
              label: "",
              render: (c) => (
                <span style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                  <Link href={`/admin/coupons/${c.id}`} className="btn btn-secondary btn-sm">
                    <Icon name="edit" size={13} /> Edit
                  </Link>
                  <ActionForm action={setCouponActive.bind(null, c.id, !c.active)} submitLabel={c.active ? "Pause" : "Activate"} submitClassName="btn btn-secondary btn-sm" inline />
                  {c.redeemed_count === 0 && (
                    <ActionForm action={deleteCoupon.bind(null, c.id)} submitLabel="Delete" submitClassName="btn btn-secondary btn-sm" confirmMessage={`Delete coupon ${c.code}?`} inline />
                  )}
                </span>
              ),
              align: "right" as const,
            },
          ]}
        />
      </SectionCard>

      <div style={{ height: 16 }} />
      <SectionCard title="Recent uses" flush>
        <FilterBar
          basePath="/admin/coupons"
          values={pick(params, USE_KEYS)}
          hidden={pick(params, COUPON_KEYS)}
          dates
          selects={[{ name: "ucoupon", label: "Coupon", options: list.map((c) => ({ value: c.id, label: c.code })) }]}
          texts={[{ name: "member", placeholder: "Member name or username" }]}
          right={
            <ExportCsvButton
              filename="brandgills-coupon-uses.csv"
              headers={["Date", "Code", "Member", "Plan", "Discount", "Paid"]}
              rows={used.map((r) => [r.created_at.slice(0, 10), codeOf.get(r.coupon_id) ?? "", displayName(people.get(r.profile_id)), r.plan_name ?? "", Number(r.discount_inr), Number(r.paid_inr)])}
            />
          }
        />
        <DataTable
          rows={used.slice(0, 25)}
          emptyTitle={allUsed.length ? "No use matches these filters" : "No coupon has been used yet"}
          columns={[
            { label: "Member", render: (r) => <PersonCell href={`/admin/users/${r.profile_id}`} name={displayName(people.get(r.profile_id))} avatarUrl={people.get(r.profile_id)?.avatar_url} /> },
            { label: "Coupon", render: (r) => codeOf.get(r.coupon_id) ?? "—" },
            { label: "Plan", render: (r) => r.plan_name ?? "—" },
            { label: "Discount", render: (r) => fmtAdmin(Number(r.discount_inr)), align: "right" as const, nowrap: true },
            { label: "Paid", render: (r) => fmtAdmin(Number(r.paid_inr)), align: "right" as const, nowrap: true },
            { label: "Date", render: (r) => fmtDate(r.created_at), nowrap: true },
          ]}
        />
      </SectionCard>
    </div>
  );
}
