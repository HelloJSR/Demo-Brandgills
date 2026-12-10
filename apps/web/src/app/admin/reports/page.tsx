import { createClient } from "@/lib/supabase/server";
import { ReportsDashboard } from "@/components/admin/ReportsDashboard";
import { DataTable } from "@/components/ui/DataTable";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { FilterBar, SectionCard } from "@/components/admin/AdminUi";
import { dateRange, humanize } from "@/lib/admin/data";
import { getLocationScope } from "@/lib/admin/location";
import { OWNER_JOIN, WITHDRAWAL_OWNER_JOIN, geoCols, geoPeople, geoWhere } from "@/lib/admin/geo-scope";
import { ROLE_LABEL } from "@/lib/nav-config";
import { nowMs } from "@/lib/format";
import { COLLAB_STAGE_LABEL, type CollabStage } from "@brandgills/shared";
import { getAdminMoney } from "@/lib/admin/money";

type Search = { from?: string; to?: string; range?: string };
type Row = [string, number | string, ...(number | string)[]];

function countBy<T>(rows: T[], key: (r: T) => string): Record<string, number> {
  return rows.reduce<Record<string, number>>((acc, r) => {
    const k = key(r);
    acc[k] = (acc[k] ?? 0) + 1;
    return acc;
  }, {});
}

function ReportTable({ title, headers, rows, filename }: { title: string; headers: string[]; rows: Row[]; filename: string }) {
  return (
    <SectionCard title={title} flush actions={<ExportCsvButton filename={filename} headers={headers} rows={rows} />}>
      <DataTable<Row>
        rows={rows}
        emptyTitle="No data in this period"
        columns={headers.map((h, i) => ({ label: h, render: (r: Row) => r[i] ?? "" }))}
      />
    </SectionCard>
  );
}

// Platform-wide reporting (§4.16 / §4.18): users, campaigns, collaborations,
// finance, memberships, credits, marketing and AI — for any date range,
// each exportable to CSV (opens directly in Excel).
export default async function AdminReportsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { fmtAdmin } = await getAdminMoney();
  const params = await searchParams;
  const defaultFrom = new Date(nowMs() - 29 * 86_400_000).toISOString().slice(0, 10);
  const from = params.from || defaultFrom;
  const to = params.to || new Date().toISOString().slice(0, 10);
  const { fromIso, toIso } = dateRange(from, to);
  const supabase = await createClient();
  const geo = await getLocationScope();

  const inRange = <T extends { gte: (c: string, v: string) => T; lte: (c: string, v: string) => T }>(q: T, col = "created_at"): T => {
    let out = q;
    if (fromIso) out = out.gte(col, fromIso);
    if (toIso) out = out.lte(col, toIso);
    return out;
  };

  const [
    { data: users },
    { data: campaigns },
    { data: collabs },
    { data: wallet },
    { data: credits },
    { data: memberships },
    { data: withdrawals },
    { data: marketing },
    { data: ai },
  ] = await Promise.all([
    geoPeople(inRange(supabase.from("profiles").select("account_type, status")).limit(20000), geo),
    geoWhere(inRange(supabase.from("campaigns").select(geoCols("status, campaign_type, budget", OWNER_JOIN, geo))).limit(20000), geo, "profiles.country", "brand_id"),
    geoWhere(inRange(supabase.from("collaborations").select(geoCols("stage, amount", "brand:profiles!brand_id!inner(country)", geo))).limit(20000), geo, "brand.country", "brand_id"),
    geoWhere(inRange(supabase.from("wallet_transactions").select(geoCols("type, amount, direction, platform_fee", OWNER_JOIN, geo))).limit(50000), geo, "profiles.country", "profile_id"),
    geoWhere(inRange(supabase.from("credit_transactions").select(geoCols("type, amount, direction, price_inr", OWNER_JOIN, geo))).limit(50000), geo, "profiles.country", "profile_id"),
    geoWhere(inRange(supabase.from("membership_subscriptions").select(geoCols("plan_name, price_inr, source", OWNER_JOIN, geo))).limit(20000), geo, "profiles.country", "profile_id"),
    geoWhere(inRange(supabase.from("withdrawal_requests").select(geoCols("status, amount, platform_fee", WITHDRAWAL_OWNER_JOIN, geo)), "requested_at").limit(20000), geo, "profiles.country", "creator_id"),
    geoWhere(inRange(supabase.from("marketing_campaigns").select(geoCols("channel, status, recipient_count", OWNER_JOIN, geo))).limit(20000), geo, "profiles.country", "brand_id"),
    geoWhere(inRange(supabase.from("ai_usage_logs").select(geoCols("tool, credits_used, status", OWNER_JOIN, geo))).limit(50000), geo, "profiles.country", "profile_id"),
  ]);

  // Users
  const userRows = (users ?? []) as { account_type: string; status: string }[];
  const byRole = countBy(userRows, (u) => u.account_type);
  const activeByRole = countBy(userRows.filter((u) => u.status === "active"), (u) => u.account_type);
  const usersTable: Row[] = Object.keys(byRole).map((r) => [ROLE_LABEL[r as keyof typeof ROLE_LABEL] ?? r, byRole[r], activeByRole[r] ?? 0]);

  // Campaigns
  const campaignRows = (campaigns ?? []) as { status: string; campaign_type: string; budget: number | null }[];
  const campaignTable: Row[] = Object.entries(countBy(campaignRows, (c) => c.campaign_type)).map(([t, n]) => [
    humanize(t),
    n,
    campaignRows.filter((c) => c.campaign_type === t && c.status === "completed").length,
    fmtAdmin(campaignRows.filter((c) => c.campaign_type === t).reduce((s, c) => s + Number(c.budget ?? 0), 0)),
  ]);

  // Collaborations
  const collabRows = (collabs ?? []) as { stage: CollabStage; amount: number | null }[];
  const collabTable: Row[] = Object.entries(countBy(collabRows, (c) => c.stage)).map(([s, n]) => [
    COLLAB_STAGE_LABEL[s as CollabStage] ?? s,
    n,
    fmtAdmin(collabRows.filter((c) => c.stage === s).reduce((sum, c) => sum + Number(c.amount ?? 0), 0)),
  ]);
  const completed = collabRows.filter((c) => ["payment", "completion", "rating"].includes(c.stage)).length;
  const closed = collabRows.filter((c) => ["payment", "completion", "rating", "cancelled", "declined"].includes(c.stage)).length;

  // Finance
  const walletRows = (wallet ?? []) as { type: string; amount: number; direction: string; platform_fee: number | null }[];
  const creditRows = (credits ?? []) as { type: string; amount: number; direction: string; price_inr: number | null }[];
  const membershipRows = (memberships ?? []) as { plan_name: string; price_inr: number; source: string }[];
  const withdrawalRows = (withdrawals ?? []) as { status: string; amount: number; platform_fee?: number | null }[];
  const walletSum = (type: string, key: "amount" | "platform_fee" = "amount") => walletRows.filter((w) => w.type === type).reduce((s, w) => s + Number(w[key] ?? 0), 0);
  // The creator fee is taken on withdrawals now; payouts released before that held it back.
  const commission = walletSum("collaboration_payout", "platform_fee") + withdrawalRows.filter((w) => w.status === "paid").reduce((s, w) => s + Number(w.platform_fee ?? 0), 0);
  const creditSales = creditRows.filter((c) => c.type === "credit_purchase").reduce((s, c) => s + Number(c.price_inr ?? 0), 0);
  const membershipSales = membershipRows.reduce((s, m) => s + Number(m.price_inr), 0);
  const financeTable: Row[] = [
    ["Secured deposits (brand top-ups)", fmtAdmin(walletSum("escrow_deposit"))],
    ["Funds secured for collaborations", fmtAdmin(walletSum("escrow_hold"))],
    ["Payouts released to creators", fmtAdmin(walletSum("collaboration_payout"))],
    ["Platform fee (creator fee, on withdrawals)", fmtAdmin(commission)],
    ["Secured amounts, net in this period (campaigns + deals)", fmtAdmin(walletSum("campaign_escrow_lock") - walletSum("campaign_escrow_release") - walletSum("campaign_fee_release") - walletSum("campaign_escrow_refund") + walletSum("escrow_hold") + walletSum("brand_fee_hold") - walletSum("collaboration_payout") - walletSum("escrow_refund") - walletSum("brand_fee_hold_release") - walletSum("brand_fee_hold_refund"))],
    ["Platform fee (brand fee, net of returns)", fmtAdmin(walletSum("brand_platform_fee") - walletSum("brand_fee_refund"))],
    ["Credit package sales", fmtAdmin(creditSales)],
    ["Membership sales", fmtAdmin(membershipSales)],
    ["Refunds issued", fmtAdmin(walletSum("refund") + walletSum("escrow_refund"))],
    ["Withdrawals paid", fmtAdmin(withdrawalRows.filter((w) => w.status === "paid").reduce((s, w) => s + Number(w.amount), 0))],
    ["Withdrawals pending", fmtAdmin(withdrawalRows.filter((w) => w.status === "pending").reduce((s, w) => s + Number(w.amount), 0))],
  ];

  // Credits & memberships
  const creditsIn = creditRows.filter((c) => c.direction === "credit").reduce((s, c) => s + c.amount, 0);
  const creditsOut = creditRows.filter((c) => c.direction === "debit").reduce((s, c) => s + c.amount, 0);
  const creditTable: Row[] = Object.entries(countBy(creditRows, (c) => c.type)).map(([t, n]) => [
    humanize(t),
    n,
    creditRows.filter((c) => c.type === t).reduce((s, c) => s + c.amount, 0),
  ]);
  const membershipTable: Row[] = Object.entries(countBy(membershipRows, (m) => m.plan_name)).map(([p, n]) => [
    p,
    n,
    membershipRows.filter((m) => m.plan_name === p && m.source === "self").length,
    fmtAdmin(membershipRows.filter((m) => m.plan_name === p).reduce((s, m) => s + Number(m.price_inr), 0)),
  ]);

  // Marketing & AI
  const marketingRows = (marketing ?? []) as { channel: string; status: string; recipient_count: number }[];
  const marketingTable: Row[] = Object.entries(countBy(marketingRows, (m) => `${m.channel}|${m.status}`)).map(([k, n]) => {
    const [channel, status] = k.split("|");
    return [humanize(channel), humanize(status), n, marketingRows.filter((m) => m.channel === channel && m.status === status).reduce((s, m) => s + m.recipient_count, 0)];
  });
  const aiRows = (ai ?? []) as { tool: string; credits_used: number; status: string }[];
  const aiTable: Row[] = Object.entries(countBy(aiRows, (a) => a.tool)).map(([t, n]) => [
    humanize(t),
    n,
    aiRows.filter((a) => a.tool === t).reduce((s, a) => s + (a.credits_used ?? 0), 0),
    aiRows.filter((a) => a.tool === t && a.status === "failed").length,
  ]);

  const suffix = `${from}_to_${to}`;

  return (
    <div>
      <ReportsDashboard from={from} to={to} range={params.range} />

      <div className="rp-section">
        <h3>Detailed reports &amp; exports</h3>
        <p>Every table below follows the same dates and downloads as a CSV file.</p>
      </div>

      <div className="admin-two-col">
        <div>
          <ReportTable title="User Registrations" headers={["Role", "Registered", "Now active"]} rows={usersTable} filename={`users_${suffix}.csv`} />
          <ReportTable title="Campaigns by Type" headers={["Type", "Created", "Completed", "Total budget"]} rows={campaignTable} filename={`campaigns_${suffix}.csv`} />
          <ReportTable title="Collaborations by Stage" headers={["Stage", "Count", "Value"]} rows={collabTable} filename={`collaborations_${suffix}.csv`} />
          <ReportTable title="Marketing Campaigns" headers={["Channel", "Status", "Campaigns", "Recipients"]} rows={marketingTable} filename={`marketing_${suffix}.csv`} />
        </div>
        <div>
          <ReportTable title="Finance Summary" headers={["Metric", "Amount"]} rows={financeTable} filename={`finance_${suffix}.csv`} />
          <ReportTable
            title={`Credits (${creditsIn} issued · ${creditsOut} used)`}
            headers={["Transaction type", "Transactions", "Credits"]}
            rows={creditTable}
            filename={`credits_${suffix}.csv`}
          />
          <ReportTable title="Membership Activations" headers={["Plan", "Activations", "Self-purchased", "Revenue"]} rows={membershipTable} filename={`memberships_${suffix}.csv`} />
          <ReportTable title="AI Usage" headers={["Tool", "Generations", "Credits", "Failed"]} rows={aiTable} filename={`ai_usage_${suffix}.csv`} />
        </div>
      </div>
    </div>
  );
}
