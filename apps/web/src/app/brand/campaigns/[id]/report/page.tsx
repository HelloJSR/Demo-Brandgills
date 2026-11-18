import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getBrandCampaignById } from "@/lib/campaign-data";
import { getCampaignReport } from "@/lib/campaign-report";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { PrintButton } from "@/components/wallet/PrintButton";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate, fmtNumber } from "@/lib/format";

const STAGE_LABEL: Record<string, string> = {
  agreement: "Agreement",
  scheduling: "Awaiting Payment",
  escrow_funded: "Funds secured",
  content_creation: "Creating content",
  content_submission: "Content submitted",
  review: "In review",
  revision: "Revision",
  approval: "Approved",
  payment: "Payment",
  completion: "Completed",
  rating: "Completed",
  cancelled: "Cancelled",
  negotiation: "Negotiation",
};

export default async function CampaignReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const c = await getBrandCampaignById(profile.id, id);
  if (!c) notFound();
  const r = await getCampaignReport(c.id, profile.id);
  const money = (n: number | null) => (n == null ? "—" : fmtCurrencyLocalized(n, profile.country));
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

  const funnel = [
    { label: "Applications", value: r.applications.total },
    { label: "Creators hired", value: r.hires.total },
    { label: "Content submitted", value: r.deliverables.total ? r.deliverables.approved + r.deliverables.inReview + r.deliverables.revision : 0 },
    { label: "Content approved", value: r.deliverables.approved },
    { label: "Collabs completed", value: r.hires.completed },
  ];
  const top = Math.max(1, ...funnel.map((f) => f.value));

  return (
    <div>
      <div className="breadcrumb cr-noprint">
        <Link className="bc-link" href="/brand/campaigns">
          Campaign Briefs
        </Link>
        <Icon name="chevronRight" size={11} />
        <Link className="bc-link" href={`/brand/campaigns/${c.id}`}>
          {c.title}
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>Report</span>
      </div>

      <PageHeader
        title={`${c.title} — performance`}
        sub={`${c.status.replace(/_/g, " ")} · Posted ${fmtDate(c.created_at)} · Generated ${fmtDate(new Date().toISOString())}`}
        actions={
          <span className="cr-noprint">
            <PrintButton label="Download PDF" />
          </span>
        }
      />

      <div className="cr-kpis">
        <div className="cr-kpi">
          <small>Committed spend</small>
          <b>{money(r.spend.committed)}</b>
          <span>{money(r.spend.paid)} paid out · budget {money(c.budget)}</span>
        </div>
        <div className="cr-kpi">
          <small>Creator reach</small>
          <b>{fmtNumber(r.reach.followers)}</b>
          <span>Followers of hired creators</span>
        </div>
        <div className="cr-kpi">
          <small>Est. engagements</small>
          <b>{fmtNumber(r.reach.estEngagements)}</b>
          <span>{r.reach.avgEngagement != null ? `${r.reach.avgEngagement.toFixed(1)}% avg engagement` : "No engagement data yet"}</span>
        </div>
        <div className="cr-kpi">
          <small>Cost per 1K reach</small>
          <b>{money(r.costPerThousand)}</b>
          <span>Cost / engagement {money(r.costPerEngagement)}</span>
        </div>
        <div className="cr-kpi">
          <small>On-time delivery</small>
          <b>{r.onTimeRate != null ? `${r.onTimeRate}%` : "—"}</b>
          <span>{r.deliverables.overdue > 0 ? `${r.deliverables.overdue} overdue now` : "Nothing overdue"}</span>
        </div>
      </div>

      <div className="grid grid-12 gap-16 mb-16">
        <div className="col-span-7 card">
          <div className="card-header">
            <h3>Campaign funnel</h3>
          </div>
          <div className="cr-funnel">
            {funnel.map((f) => (
              <div className="cr-step" key={f.label}>
                <span>{f.label}</span>
                <div className="cr-bar">
                  <i style={{ width: `${Math.max(f.value ? 3 : 0, (f.value / top) * 100)}%` }} />
                </div>
                <b>{f.value}</b>
              </div>
            ))}
          </div>
        </div>
        <div className="col-span-5 card">
          <div className="card-header">
            <h3>At a glance</h3>
          </div>
          <div className="cbc-meta">
            <div>
              <span>Selection rate</span>
              <b>{r.applications.total ? `${pct(r.applications.selected, r.applications.total)}%` : "—"}</b>
            </div>
            <div>
              <span>Pending applications</span>
              <b>{r.applications.pending}</b>
            </div>
            <div>
              <span>Slots filled</span>
              <b>
                {r.hires.total} / {c.eligibility?.open_slots ? "any" : c.creator_slots}
              </b>
            </div>
            <div>
              <span>Live collaborations</span>
              <b>{r.hires.live}</b>
            </div>
            <div>
              <span>Content approved</span>
              <b>
                {r.deliverables.approved} / {r.deliverables.total}
              </b>
            </div>
            <div>
              <span>Needs revision</span>
              <b>{r.deliverables.revision}</b>
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3>Creators</h3>
          <span className="text-sm text-muted">{r.creators.length} hired</span>
        </div>
        {r.creators.length === 0 ? (
          <p className="text-sm text-muted">No creators hired on this campaign yet.</p>
        ) : (
          <div className="cr-table-wrap">
            <table className="cr-table">
              <thead>
                <tr>
                  <th>Creator</th>
                  <th>Platform</th>
                  <th>Stage</th>
                  <th>Fee</th>
                  <th>Followers</th>
                  <th>Engagement</th>
                  <th>Content</th>
                  <th>Links</th>
                </tr>
              </thead>
              <tbody>
                {r.creators.map((row) => (
                  <tr key={row.collaborationId}>
                    <td>
                      <Link href={`/brand/collaborations/${row.collaborationId}`}>{row.name}</Link>
                    </td>
                    <td>{row.platform ?? "—"}</td>
                    <td>{STAGE_LABEL[row.stage] ?? row.stage.replace(/_/g, " ")}</td>
                    <td>{money(row.amount)}</td>
                    <td>{fmtNumber(row.followers)}</td>
                    <td>{row.engagement != null ? `${row.engagement.toFixed(1)}%` : "—"}</td>
                    <td>
                      {row.deliverablesApproved} / {row.deliverablesTotal} approved
                    </td>
                    <td>
                      {row.contentLinks.length
                        ? row.contentLinks.map((l, i) => (
                            <a key={l} href={l} target="_blank" rel="noreferrer noopener" style={{ marginRight: 8 }}>
                              Post {i + 1}
                            </a>
                          ))
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="text-sm text-muted mt-16">Reach and engagement are estimated from each creator&apos;s connected channels at the time of the report, not from post-level analytics.</p>
    </div>
  );
}
