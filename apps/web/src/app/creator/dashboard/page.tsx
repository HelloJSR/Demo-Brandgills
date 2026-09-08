import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreatorDashboardData } from "./data";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { RingGauge } from "@/components/dashboard/RingGauge";
import { SegBar } from "@/components/dashboard/SegBar";
import { EmptyState } from "@/components/ui/EmptyState";
import { DataTable } from "@/components/ui/DataTable";
import { Icon } from "@/components/icons/Icon";
import { fmtCurrency } from "@/lib/format";

export default async function CreatorDashboardPage() {
  const profile = await getCurrentProfile();
  const data = await getCreatorDashboardData(profile.id);
  const firstName = (profile.full_name || profile.username || "there").split(" ")[0];

  return (
    <div className="dashboard-rich dashboard-creator">
      <PageHeader
        title={`Good morning, ${firstName}`}
        sub="Here's what's happening across your collaborations today."
        actions={
          <>
            <Link href="/creator/calendar" className="btn btn-secondary" prefetch={false}>
              <Icon name="calendar" size={15} /> View Calendar
            </Link>
            <Link href="/creator/campaigns" className="btn btn-gold" prefetch={false}>
              <Icon name="plus" size={15} /> Browse Campaigns
            </Link>
          </>
        }
      />

      <div className="grid grid-4 mb-16">
        <MetricCard label="Active Collaborations" value={data.activeCollaborations} icon="collab" />
        <MetricCard label="New Invitations" value={data.invitations} icon="chat" />
        <MetricCard label="Upcoming Deliverables" value={data.upcomingDeliverables} icon="calendar" />
        <MetricCard label="Total Earnings (This Month)" value={fmtCurrency(data.earningsThisMonth)} icon="wallet" />
      </div>

      <div className="grid grid-12 gap-16 mb-16">
        <div className="col-span-8">
          <div className="card performance-card">
            <div className="card-header performance-header">
              <div>
                <div className="performance-title">
                  <h3>Social Performance</h3>
                </div>
                <p>Connected channel snapshot</p>
              </div>
              <div className="performance-actions">
                <Link href="/creator/social" className="card-link" prefetch={false}>
                  Manage accounts <Icon name="chevronRight" size={12} />
                </Link>
              </div>
            </div>
            {data.socialAccounts.length === 0 ? (
              <div style={{ padding: 24 }}>
                <EmptyState
                  icon="social"
                  title="No social accounts connected"
                  desc="Connect Instagram, YouTube or other platforms so brands can see your reach."
                  action={
                    <Link href="/creator/social" className="btn btn-gold btn-sm" prefetch={false}>
                      Connect an account
                    </Link>
                  }
                />
              </div>
            ) : (
              <div className="grid grid-3" style={{ padding: 22 }}>
                {data.socialAccounts.map((s) => (
                  <div className="card card-tight" key={s.platform}>
                    <div className="fw-600 mb-8">{s.platform}</div>
                    <div className="flex justify-between mb-8">
                      <span className="text-sm text-muted">Followers</span>
                      <span className="fw-600">{s.followers.toLocaleString("en-IN")}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted">Engagement</span>
                      <span className="fw-600">{s.engagement}%</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card mt-16">
            <div className="card-header">
              <h3>Pending Actions</h3>
            </div>
            {data.pendingActions.length === 0 ? (
              <EmptyState icon="checkCircle" title="Nothing needs your attention" desc="You're all caught up." compact />
            ) : (
              <div className="timeline">
                {data.pendingActions.map((a, i) => (
                  <div className="t-item" key={i}>
                    <div className="t-title">{a.title}</div>
                    <div className="t-meta">{a.meta}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="col-span-4">
          <div className="card mb-16">
            <div className="card-header">
              <h3>Wallet & Membership</h3>
            </div>
            <div className="flex justify-between mb-8">
              <span className="text-sm text-muted">Wallet Balance</span>
              <span className="fw-600">{fmtCurrency(profile.wallet_balance ?? 0)}</span>
            </div>
            <div className="flex justify-between mb-8">
              <span className="text-sm text-muted">Available Credits</span>
              <span className="fw-600">{profile.credits ?? 0}</span>
            </div>
            <div className="flex justify-between mb-12">
              <span className="text-sm text-muted">Membership</span>
              <span className="badge badge-gold">{profile.membership_plan || "None"}</span>
            </div>
            <Link href="/creator/wallet" className="btn btn-secondary btn-block" prefetch={false}>
              Manage Wallet
            </Link>
          </div>
          <div className="card mb-16">
            <div className="card-header">
              <h3>Profile Completion</h3>
            </div>
            <div className="progress">
              <div className="progress-bar" style={{ width: `${data.profileCompletionPct}%` }} />
            </div>
            <div className="text-xs text-muted mt-8">
              {Math.round(data.profileCompletionPct)}% complete
              {data.profileCompletionPct < 100 && (
                <>
                  {" "}
                  — <Link href="/creator/profile" prefetch={false}>finish your profile</Link>.
                </>
              )}
            </div>
          </div>
          <div className="card">
            <div className="card-header">
              <h3>Ratings</h3>
            </div>
            {data.ratingCount === 0 ? (
              <div className="text-sm text-muted">No ratings yet — complete a collaboration to get your first review.</div>
            ) : (
              <div className="flex items-center gap-8">
                <span style={{ fontSize: 26, fontWeight: 700 }}>{data.avgRating.toFixed(1)}</span>
                <div>
                  <Icon name="star" size={16} />
                  <div className="text-xs text-muted">{data.ratingCount} reviews</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-12 gap-16 mb-16">
        <div className="col-span-7">
          <div className="card">
            <div className="card-header">
              <h3>Earnings Breakdown</h3>
              <Link href="/creator/wallet" className="card-link" prefetch={false}>
                Full report
              </Link>
            </div>
            {data.earningsSegments.length === 0 ? (
              <EmptyState icon="wallet" title="No earnings yet this month" desc="Completed collaborations will show up here." compact />
            ) : (
              <>
                <div className="text-xs text-muted mb-8">{fmtCurrency(data.earningsThisMonth)} total earnings this month</div>
                <SegBar segments={data.earningsSegments} />
              </>
            )}
          </div>
        </div>
        <div className="col-span-5">
          <div className="card">
            <div className="card-header">
              <h3>Performance Snapshot</h3>
            </div>
            <div className="gauge-row" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
              <RingGauge pct={data.profileCompletionPct} color="var(--color-gold)" label="Profile" sub="complete" />
              <RingGauge
                pct={data.ratingCount > 0 ? (data.avgRating / 5) * 100 : 0}
                color="var(--color-success)"
                label="Rating"
                sub={data.ratingCount > 0 ? `${data.ratingCount} reviews` : "No reviews"}
                displayText={data.ratingCount > 0 ? `${data.avgRating.toFixed(1)}★` : "—"}
              />
              <RingGauge pct={data.onTimeDeliveryPct} color="#b15fe0" label="On-time Delivery" sub="of deliverables" />
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3>Upcoming Meetings</h3>
        </div>
        <DataTable
          columns={[
            { label: "Date", render: (r: (typeof data.upcomingMeetings)[number]) => r.date },
            { label: "Title", render: (r) => r.title },
            { label: "Type", render: (r) => r.type },
          ]}
          rows={data.upcomingMeetings}
          emptyTitle="No upcoming meetings"
          emptyDesc="Meetings scheduled from your collaborations will appear here."
        />
      </div>
    </div>
  );
}
