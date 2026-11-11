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
type Search = { from?: string; to?: string; range?: string };

export default async function AdminCouponsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { fmtAdmin, moneyIcon } = await getAdminMoney();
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
  const used = (redemptions ?? []) as Redemption[];
  const codeOf = new Map(list.map((c) => [c.id, c.code]));
  const people = await getProfilesMap(used.slice(0, 25).map((r) => r.profile_id));
  const now = nowMs();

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
        <DataTable
          rows={list}
          emptyTitle="No coupons yet"
          emptyDesc="Create a coupon to give creators, brands or agencies a discount on a membership."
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
          values={params}
          dates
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
          emptyTitle="No coupon has been used yet"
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
