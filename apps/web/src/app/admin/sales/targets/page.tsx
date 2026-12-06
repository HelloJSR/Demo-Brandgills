import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { DataTable } from "@/components/ui/DataTable";
import { PersonCell } from "@/components/ui/cells";
import { ActionForm } from "@/components/admin/ActionForm";
import { Icon } from "@/components/icons/Icon";
import { getAdminMoney } from "@/lib/admin/money";
import { getPhotosMap, displayName } from "@/lib/admin/data";
import { countsForTarget, isLive, monthStartIso } from "@/lib/sales-portal";
import type { ReferralSale } from "@brandgills/shared";
import { setMemberTarget } from "../actions";

// Admin → Sales Team & Referrals → Targets: every member's target for this
// month, how much they've reached, and a quick box to set or change it.
// Notes and the reward image stay on the member's own page (Edit).

type Member = { id: string; full_name: string | null; business_name: string | null; username: string | null; status: string; metadata: Record<string, unknown> | null };
type Search = { show?: string };

export default async function SalesTargetsAdminPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const { fmtAdmin, toAdmin, ADMIN_CURRENCY_CODE } = await getAdminMoney();
  const supabase = await createClient();
  const monthStart = monthStartIso();
  const monthLabel = new Date(monthStart).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  const [{ data: members }, { data: targets }, { data: sales }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, business_name, username, status, metadata").eq("account_type", "sales").order("created_at"),
    supabase.from("sales_targets").select("sales_id, target_amount, note, banner_url").eq("period_start", monthStart),
    supabase.from("referral_sales").select("sales_id, status, sale_amount, level, franchise_kind, created_at").gte("created_at", monthStart).limit(10000),
  ]);

  const targetBy = new Map(((targets ?? []) as { sales_id: string; target_amount: number; note: string | null; banner_url: string | null }[]).map((t) => [t.sales_id, t]));
  const achievedBy = new Map<string, number>();
  for (const s of (sales ?? []) as Pick<ReferralSale, "sales_id" | "status" | "sale_amount" | "level" | "franchise_kind" | "created_at">[]) {
    if (!countsForTarget(s) || !isLive(s)) continue;
    achievedBy.set(s.sales_id, (achievedBy.get(s.sales_id) ?? 0) + Number(s.sale_amount));
  }

  const all = ((members ?? []) as Member[]).filter((m) => m.status !== "deleted");
  const rowsAll = all.map((m) => {
    const t = targetBy.get(m.id);
    const target = t ? Number(t.target_amount) : 0;
    const achieved = achievedBy.get(m.id) ?? 0;
    return { m, target, achieved, pct: target > 0 ? Math.round((achieved / target) * 100) : null, extras: !!(t?.note || t?.banner_url) };
  });
  const show = params.show === "set" || params.show === "unset" || params.show === "hit" ? params.show : "all";
  const rows = rowsAll
    .filter((r) => (show === "set" ? r.target > 0 : show === "unset" ? r.target === 0 : show === "hit" ? r.target > 0 && r.achieved >= r.target : true))
    .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || displayName(a.m).localeCompare(displayName(b.m)));
  const photos = await getPhotosMap(rows.map((r) => r.m.id));

  const withTarget = rowsAll.filter((r) => r.target > 0);
  const totalTarget = withTarget.reduce((a, r) => a + r.target, 0);
  const totalReached = withTarget.reduce((a, r) => a + Math.min(r.achieved, r.target), 0);
  const hit = withTarget.filter((r) => r.achieved >= r.target).length;
  const now = new Date();
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();

  const FILTERS: { key: typeof show; label: string; n: number }[] = [
    { key: "all", label: "All members", n: rowsAll.length },
    { key: "set", label: "Target set", n: withTarget.length },
    { key: "unset", label: "No target", n: rowsAll.length - withTarget.length },
    { key: "hit", label: "Reached", n: hit },
  ];

  return (
    <div>
      <PageHeader
        title="Sales Targets"
        sub={`Each member's target for ${monthLabel} and how much they've sold so far. Own direct sales count (Franchise Partners: every sale in their area). ${daysLeft} day${daysLeft === 1 ? "" : "s"} left this month.`}
      />

      <div className="grid grid-4 mb-16">
        <MetricCard label="Members with a target" value={`${withTarget.length} of ${rowsAll.length}`} icon="users" />
        <MetricCard label="Total target" value={fmtAdmin(totalTarget)} icon="target" note={monthLabel} />
        <MetricCard label="Reached so far" value={fmtAdmin(totalReached)} icon="sales" note={totalTarget ? `${Math.round((totalReached / totalTarget) * 100)}% of the total` : "No targets yet"} />
        <MetricCard label="Reached their target" value={hit} icon="checkCircle" note={withTarget.length ? `${withTarget.length - hit} still going` : "—"} />
      </div>

      <div className="aud-tabs" role="tablist" style={{ marginBottom: 16 }}>
        {FILTERS.map((f) => (
          <Link key={f.key} href={f.key === "all" ? "/admin/sales/targets" : `/admin/sales/targets?show=${f.key}`} className={`aud-tab${f.key === show ? " active" : ""}`} role="tab" aria-selected={f.key === show}>
            {f.label} <span className="feat-count">{f.n}</span>
          </Link>
        ))}
      </div>

      <div className="table-wrap">
        <DataTable
          rows={rows}
          emptyTitle="No sales members here"
          emptyDesc={show === "all" ? "Add a member from Team Members first." : "Nobody matches this filter."}
          columns={[
            {
              label: "Member",
              render: (r) => <PersonCell href={`/admin/sales/members/${r.m.id}`} name={displayName(r.m)} avatarUrl={photos.get(r.m.id)} sub={r.m.status !== "active" ? r.m.status.replace(/_/g, " ") : r.m.username ? `@${r.m.username}` : "Sales member"} />,
            },
            {
              label: `Sold in ${monthLabel.split(" ")[0]}`,
              align: "right",
              nowrap: true,
              render: (r) => fmtAdmin(r.achieved),
            },
            {
              label: "Progress",
              width: "200px",
              render: (r) =>
                r.target > 0 ? (
                  <div className="tgt-progress">
                    <span className={`tgt-bar${(r.pct ?? 0) >= 100 ? " done" : ""}`}>
                      <em style={{ width: `${Math.min(100, r.pct ?? 0)}%` }} />
                    </span>
                    <small>
                      {r.pct}% of {fmtAdmin(r.target)}
                    </small>
                  </div>
                ) : (
                  <small className="text-muted">No target</small>
                ),
            },
            {
              label: `Target (${ADMIN_CURRENCY_CODE})`,
              width: "260px",
              render: (r) => (
                <ActionForm action={setMemberTarget.bind(null, r.m.id)} submitLabel="Save" submitClassName="btn btn-secondary btn-sm" inline className="feat-pos-form">
                  <input name="target" type="number" min="0" step="1" defaultValue={r.target ? toAdmin(r.target) : ""} placeholder="Not set" className="admin-input-sm tgt-input" aria-label={`Target for ${displayName(r.m)}`} />
                </ActionForm>
              ),
            },
            {
              label: "",
              align: "right",
              nowrap: true,
              render: (r) => (
                <Link href={`/admin/sales/members/${r.m.id}`} className="btn btn-ghost btn-sm" title="Notes and reward image for the target">
                  <Icon name="edit" size={13} /> {r.extras ? "Reward & notes" : "Add reward"}
                </Link>
              ),
            },
          ]}
        />
      </div>
      <p className="text-xs text-muted" style={{ marginTop: 10 }}>
        Leave the box empty (or 0) and press Save to remove a target. A new month starts with no targets; set them again here.
      </p>
    </div>
  );
}
