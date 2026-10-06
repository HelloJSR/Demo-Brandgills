import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreatorReport, type ReportCollab } from "@/lib/creator-reports";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { DataTable } from "@/components/ui/DataTable";
import { DetailList, DetailSection } from "@/components/ui/DrawerRow";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { AreaChart } from "@/components/admin/AdminCharts";
import { fmtCurrencyLocalized, inrToLocal } from "@/lib/currency";
import { fmtDate, fmtNumber, nowMs } from "@/lib/format";
import { parseRangeKey, rangeBounds } from "@/lib/date-range";
import { DateRangeFilter } from "@/components/ui/DateRangeFilter";
import { ProfileHealthBanner, type HealthMetric } from "@/components/creator/ProfileHealthBanner";
import { AudienceChart } from "@/components/creator/AudienceChart";
import { getProfileHealth } from "@/lib/profile-health";
import { createClient } from "@/lib/supabase/server";

const STAGE_LABEL: Record<string, string> = {
  invitation: "Invitation",
  application: "Applied",
  negotiation: "Negotiation",
  agreement: "Agreement",
  scheduling: "Scheduling",
  escrow_funded: "Escrow funded",
  content_creation: "Creating content",
  content_submission: "Submitted",
  review: "In review",
  revision: "Revision",
  approval: "Approved",
  payment: "Payment",
  completion: "Completed",
  rating: "Completed",
  cancelled: "Cancelled",
  declined: "Declined",
};

type BrandRow = { brandId: string; brandName: string; collabs: number; completed: number; earned: number; fees: number; items: ReportCollab[] };

// §4.16 Reports for creators: earnings, collaboration outcomes, delivery and audience.
export default async function CreatorReportsPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const profile = await getCurrentProfile();
  const range = parseRangeKey(sp.range);
  const bounds = rangeBounds(range, new Date(nowMs()), sp.from, sp.to);
  const supabase = await createClient();
  const [r, health, { data: cp }] = await Promise.all([
    getCreatorReport(profile.id, bounds),
    getProfileHealth(profile.id, profile.username),
    supabase.from("creator_profiles").select("avatar_url").eq("profile_id", profile.id).maybeSingle(),
  ]);
  const money = (n: number) => fmtCurrencyLocalized(n, profile.country);
  const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "—");

  // Profile health banner: five 0–100 areas from the creator's own data; the ring is their average.
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  const d = r.deliverables;
  const weeks = r.followersByWeek.filter((w) => w.count > 0);
  const growth = weeks.length > 1 && weeks[0].count > 0 ? ((weeks[weeks.length - 1].count - weeks[0].count) / weeks[0].count) * 100 : null;
  const totalFollowers = r.platforms.reduce((n, p) => n + p.followers, 0);
  const engagement = totalFollowers > 0 ? r.platforms.reduce((n, p) => n + p.engagement * p.followers, 0) / totalFollowers : 0;
  const live = r.collabs.filter((c) => c.stage !== "declined" && c.stage !== "cancelled").length;
  const healthMetrics: HealthMetric[] = [
    { label: "Profile Completeness", icon: "users", value: clamp(health.score) },
    { label: "Content Performance", icon: "image", value: clamp(d.approved > 0 ? (d.onTime / d.approved) * 100 : d.total > 0 ? (d.approved / d.total) * 100 : 0) },
    // +5% followers over 90 days = full marks, flat = 50.
    { label: "Audience Growth", icon: "trendUp", value: clamp(growth == null ? 0 : 50 + growth * 10) },
    // 6% weighted engagement rate = full marks.
    { label: "Engagement Rate", icon: "heart", value: clamp((engagement / 6) * 100) },
    { label: "Collaboration Activity", icon: "collab", value: clamp(r.collabs.length ? (live / r.collabs.length) * 100 : 0) },
  ];
  const healthScore = clamp(healthMetrics.reduce((n, m) => n + m.value, 0) / healthMetrics.length);

  const byBrand = [...r.collabs.reduce((m, c) => {
    const g = m.get(c.brandId) ?? { brandId: c.brandId, brandName: c.brandName, collabs: 0, completed: 0, earned: 0, fees: 0, items: [] as ReportCollab[] };
    g.collabs += 1;
    if (c.stage === "completion" || c.stage === "rating") g.completed += 1;
    g.earned += c.earned;
    g.fees += c.fee;
    g.items.push(c);
    m.set(c.brandId, g);
    return m;
  }, new Map<string, BrandRow>()).values()].sort((a, b) => b.earned - a.earned);

  return (
    <div>
      <PageHeader
        title="Reports"
        sub="Your earnings, collaboration outcomes, delivery record and audience growth."
        actions={
          <>
          <DateRangeFilter basePath="/creator/reports" range={range} from={sp.from} to={sp.to} />
          <ExportCsvButton
            filename="my-collaborations-report.csv"
            headers={["Brand", "Campaign", "Platform", "Stage", "Agreed amount", "Earned (net)", "Platform fee", "Deliverables approved", "On time", "Started", "Paid"]}
            rows={r.collabs.map((c) => [
              c.brandName,
              c.campaignTitle ?? "",
              c.platform ?? "",
              STAGE_LABEL[c.stage] ?? c.stage,
              money(c.amount),
              money(c.earned),
              money(c.fee),
              `${c.deliverablesApproved}/${c.deliverablesTotal}`,
              c.onTime,
              fmtDate(c.createdAt),
              c.paidAt ? fmtDate(c.paidAt) : "",
            ])}
          />
          </>
        }
      />

      <ProfileHealthBanner name={profile.full_name || profile.username || "Creator"} avatarUrl={(cp?.avatar_url as string | null) ?? null} score={healthScore} metrics={healthMetrics} />

      <div className="grid grid-4 mb-16">
        <MetricCard label="Total earned" value={money(r.totalEarned)} icon="wallet" note={`${money(r.monthEarned)} this month`} />
        <MetricCard label="Collaborations" value={r.collabs.length} icon="collab" note={`${r.completed} completed · ${r.active} active`} />
        <MetricCard label="Application success" value={pct(r.applications.accepted, r.applications.total)} icon="send" note={`${r.applications.accepted} of ${r.applications.total} accepted`} />
        <MetricCard label="On-time delivery" value={pct(r.deliverables.onTime, r.deliverables.approved)} icon="clock" note={`${r.deliverables.approved} approved · ${r.deliverables.revisions} in revision`} />
      </div>
      <div className="grid grid-4 mb-16">
        <MetricCard label="Average rating" value={r.rating.avg != null ? `${r.rating.avg} ★` : "—"} icon="star" note={`${r.rating.count} review${r.rating.count === 1 ? "" : "s"}`} />
        <MetricCard label="Platform fees" value={money(r.totalFees)} icon="dirham" note="Deducted at payout" />
        <MetricCard label="Withdrawn" value={money(r.withdrawn)} icon="trendUp" />
        <MetricCard label="Pending applications" value={r.applications.pending} icon="users" note={`${r.applications.rejected} not selected`} />
      </div>

      <div className="grid grid-2 gap-16 mb-16">
        <div className="card">
          <div className="card-header">
            <h3>Earnings · last 12 months</h3>
            <Link href="/creator/wallet/invoices" className="link text-sm">
              Invoices
            </Link>
          </div>
          <AreaChart data={r.earningsByMonth.map((m) => ({ label: m.label, count: Math.round(inrToLocal(m.count, profile.country)) }))} label="Monthly earnings" />
        </div>
        <AudienceChart data={r.followersByWeek} />
      </div>

      <div className="card mb-16">
        <div className="card-header">
          <h3>Collaboration performance</h3>
        </div>
        <DataTable<ReportCollab>
          rows={r.collabs}
          emptyTitle="No collaborations yet"
          emptyDesc="Apply to campaigns or accept an invite — each collaboration shows up here with its outcome."
          columns={[
            {
              label: "Collaboration",
              render: (c) => (
                <div className="admin-user-cell">
                  <span className="cell-primary">{c.campaignTitle || "Direct collaboration"}</span>
                  <span className="text-xs text-muted">
                    {c.brandName} · {fmtDate(c.createdAt)}
                  </span>
                </div>
              ),
            },
            { label: "Platform", render: (c) => c.platform || "—" },
            { label: "Stage", render: (c) => <span className="badge badge-neutral">{STAGE_LABEL[c.stage] ?? c.stage}</span> },
            { label: "Agreed", render: (c) => money(c.amount) },
            { label: "Earned", render: (c) => (c.earned ? money(c.earned) : "—") },
            { label: "Content", render: (c) => `${c.deliverablesApproved}/${c.deliverablesTotal} approved` },
            { label: "On time", render: (c) => (c.deliverablesApproved ? `${c.onTime}/${c.deliverablesApproved}` : "—") },
          ]}
          drawer={(c) => ({
            title: c.campaignTitle || "Direct collaboration",
            sub: (
              <>
                <span className="badge badge-neutral">{STAGE_LABEL[c.stage] ?? c.stage}</span>
                <span>{c.brandName}</span>
              </>
            ),
            body: (
              <>
                <DetailSection title="Collaboration">
                  <DetailList
                    items={[
                      { label: "Brand", value: c.brandName },
                      { label: "Platform", value: c.platform || "—" },
                      { label: "Started", value: fmtDate(c.createdAt) },
                      { label: "Deadline", value: c.deadline ? fmtDate(c.deadline) : null },
                      { label: "Stage", value: STAGE_LABEL[c.stage] ?? c.stage },
                    ]}
                  />
                </DetailSection>
                <DetailSection title="Money">
                  <DetailList
                    items={[
                      { label: "Agreed amount", value: money(c.amount) },
                      { label: "Paid to you (net)", value: c.earned ? money(c.earned) : "Not paid yet" },
                      { label: "Platform fee", value: c.fee ? money(c.fee) : null },
                      { label: "Paid on", value: c.paidAt ? fmtDate(c.paidAt) : null },
                    ]}
                  />
                </DetailSection>
                <DetailSection title="Delivery">
                  <DetailList
                    items={[
                      { label: "Deliverables", value: String(c.deliverablesTotal) },
                      { label: "Approved", value: String(c.deliverablesApproved) },
                      { label: "Delivered on time", value: c.deliverablesApproved ? `${c.onTime} of ${c.deliverablesApproved}` : "—" },
                      { label: "Needing revision", value: c.revisions ? String(c.revisions) : null },
                    ]}
                  />
                </DetailSection>
                <div className="drw-actions">
                  <Link href={`/creator/collaborations/${c.id}`} className="btn btn-gold btn-sm">
                    Open collaboration
                  </Link>
                </div>
              </>
            ),
          })}
        />
      </div>

      <div className="grid grid-2 gap-16">
        <div className="card">
          <div className="card-header">
            <h3>Earnings by brand</h3>
          </div>
          <DataTable<BrandRow>
            rows={byBrand}
            emptyTitle="No brands yet"
            columns={[
              { label: "Brand", render: (b) => <b>{b.brandName}</b> },
              { label: "Collabs", render: (b) => `${b.collabs} (${b.completed} done)` },
              { label: "Earned", render: (b) => money(b.earned) },
            ]}
            drawer={(b) => ({
              title: b.brandName,
              sub: <span>{b.collabs} collaboration{b.collabs === 1 ? "" : "s"}</span>,
              body: (
                <>
                  <DetailSection title="Summary">
                    <DetailList
                      items={[
                        { label: "Collaborations", value: String(b.collabs) },
                        { label: "Completed", value: String(b.completed) },
                        { label: "Earned (net)", value: money(b.earned) },
                        { label: "Platform fees", value: money(b.fees) },
                      ]}
                    />
                  </DetailSection>
                  <DetailSection title="Collaborations">
                    <table className="dtable">
                      <thead>
                        <tr>
                          <th>Campaign</th>
                          <th>Stage</th>
                          <th>Earned</th>
                        </tr>
                      </thead>
                      <tbody>
                        {b.items.map((c) => (
                          <tr key={c.id}>
                            <td>
                              <Link className="link" href={`/creator/collaborations/${c.id}`}>
                                {c.campaignTitle || "Direct collaboration"}
                              </Link>
                            </td>
                            <td>{STAGE_LABEL[c.stage] ?? c.stage}</td>
                            <td>{c.earned ? money(c.earned) : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </DetailSection>
                </>
              ),
            })}
          />
        </div>
        <div className="card">
          <div className="card-header">
            <h3>By platform</h3>
          </div>
          <DataTable
            rows={r.platforms}
            emptyTitle="No social accounts"
            emptyDesc="Connect your accounts from Social to see platform performance."
            columns={[
              { label: "Platform", render: (p) => <b>{p.platform}</b> },
              { label: "Followers", render: (p) => fmtNumber(p.followers) },
              { label: "Engagement", render: (p) => `${p.engagement}%` },
              { label: "90-day growth", render: (p) => (p.growth == null ? "—" : `${p.growth > 0 ? "+" : ""}${p.growth}%`) },
              { label: "Earned", render: (p) => (p.earned ? money(p.earned) : "—") },
            ]}
            drawer={(p) => ({
              title: p.platform,
              body: (
                <DetailSection title="Platform">
                  <DetailList
                    items={[
                      { label: "Followers", value: fmtNumber(p.followers) },
                      { label: "Engagement rate", value: `${p.engagement}%` },
                      { label: "Est. engagements / post", value: fmtNumber(Math.round((p.followers * p.engagement) / 100)) },
                      { label: "Growth (90 days)", value: p.growth == null ? "Not enough history yet" : `${p.growth > 0 ? "+" : ""}${p.growth}%` },
                      { label: "Collaborations here", value: String(p.collabs) },
                      { label: "Earned here", value: money(p.earned) },
                    ]}
                  />
                </DetailSection>
              ),
            })}
          />
        </div>
      </div>
    </div>
  );
}
