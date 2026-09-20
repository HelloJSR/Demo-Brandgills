import { getCurrentProfile } from "@/lib/auth/require-role";
import { getBrandReportSummary } from "@/lib/reports-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { DataTable } from "@/components/ui/DataTable";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";

export default async function BrandReportsPage() {
  const profile = await getCurrentProfile();
  const report = await getBrandReportSummary(profile.id);

  const acceptanceRate = report.totalApplications > 0 ? Math.round((report.acceptedApplications / report.totalApplications) * 100) : 0;
  const completionRate = report.totalCollaborations > 0 ? Math.round((report.completedCollaborations / report.totalCollaborations) * 100) : 0;

  const csvRows = report.campaigns.map((c) => [c.title, c.status, c.budget, c.slots, c.applications, fmtDate(c.createdAt)]);

  return (
    <div>
      <PageHeader
        title="Reports"
        sub="Campaign performance, budget utilization and collaboration outcomes."
        actions={<ExportCsvButton filename="brandgills-campaign-report.csv" headers={["Campaign", "Status", "Budget", "Slots", "Applications", "Created"]} rows={csvRows} />}
      />

      <div className="grid grid-4 mb-16">
        <MetricCard label="Total Campaigns" value={report.totalCampaigns} icon="campaigns" note={`${report.activeCampaigns} active`} />
        <MetricCard label="Applications Received" value={report.totalApplications} icon="users" note={`${acceptanceRate}% accepted`} />
        <MetricCard label="Collaborations" value={report.totalCollaborations} icon="collab" note={`${completionRate}% completed`} />
        <MetricCard label="Total Committed Value" value={fmtCurrencyLocalized(report.totalCommittedValue, profile.country)} icon="lock" />
      </div>

      <div className="grid grid-2 mb-16 gap-16">
        <MetricCard label="Completed Campaigns" value={report.completedCampaigns} icon="checkCircle" />
        <MetricCard label="Total Released to Creators" value={fmtCurrencyLocalized(report.totalReleasedValue, profile.country)} icon="wallet" />
      </div>

      <div className="card">
        <div className="card-header">
          <h3>Campaign Performance</h3>
        </div>
        <DataTable
          columns={[
            { label: "Campaign", render: (c: (typeof report.campaigns)[number]) => <span className="fw-600">{c.title}</span> },
            { label: "Status", render: (c) => <span className="badge badge-neutral">{c.status.replace(/_/g, " ")}</span> },
            { label: "Budget", render: (c) => fmtCurrencyLocalized(c.budget, profile.country) },
            { label: "Slots", render: (c) => c.slots },
            { label: "Applications", render: (c) => c.applications },
            { label: "Created", render: (c) => fmtDate(c.createdAt) },
          ]}
          rows={report.campaigns}
          emptyTitle="No campaigns yet"
          emptyDesc="Post your first campaign brief to start seeing performance data here."
        />
      </div>
    </div>
  );
}
