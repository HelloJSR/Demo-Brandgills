import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { PAGE_SIZE, displayName, getProfilesMap, pageFrom } from "@/lib/admin/data";
import { fmtDate, fmtNumber, nowMs } from "@/lib/format";

type Search = { platform?: string; health?: string; page?: string };

const PLATFORMS = ["Instagram", "Facebook", "YouTube", "LinkedIn", "TikTok", "X", "Pinterest", "Snapchat", "Website"];
const STALE_DAYS = 7;

interface SocialRow {
  id: string;
  creator_id: string;
  platform: string;
  handle: string | null;
  followers: number;
  engagement: number;
  connected: boolean;
  last_synced_at: string | null;
  token_expires_at: string | null;
}

type Health = "ok" | "stale" | "expired" | "manual";

function healthOf(r: SocialRow, now: number): Health {
  if (!r.connected) return "manual";
  if (r.token_expires_at && new Date(r.token_expires_at).getTime() < now) return "expired";
  if (!r.last_synced_at || now - new Date(r.last_synced_at).getTime() > STALE_DAYS * 86_400_000) return "stale";
  return "ok";
}

const HEALTH_META: Record<Health, { label: string; tone: string }> = {
  ok: { label: "Syncing", tone: "success" },
  stale: { label: `Not synced ${STALE_DAYS}d+`, tone: "warning" },
  expired: { label: "Re-authorization needed", tone: "danger" },
  manual: { label: "Manual (not connected)", tone: "neutral" },
};

// Integration health across every creator's linked accounts (§4.14
// "Administrator — monitor integrations and manage platform connectivity").
// Access tokens are never selected here.
export default async function AdminSocialPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const page = pageFrom(params.page);
  const now = nowMs();
  const supabase = await createClient();

  const { data: allRows } = await supabase
    .from("social_accounts")
    .select("id, creator_id, platform, handle, followers, engagement, connected, last_synced_at, token_expires_at")
    .order("followers", { ascending: false })
    .limit(10000);
  const all = (allRows ?? []) as SocialRow[];

  let filtered = all;
  if (params.platform && PLATFORMS.includes(params.platform)) filtered = filtered.filter((r) => r.platform === params.platform);
  if (params.health && params.health in HEALTH_META) filtered = filtered.filter((r) => healthOf(r, now) === params.health);
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const people = await getProfilesMap(rows.map((r) => r.creator_id));

  const byPlatform = PLATFORMS.map((p) => {
    const list = all.filter((r) => r.platform === p);
    return { platform: p, accounts: list.length, connected: list.filter((r) => r.connected).length, followers: list.reduce((s, r) => s + (r.followers ?? 0), 0) };
  }).filter((p) => p.accounts > 0);
  const counts = all.reduce<Record<Health, number>>((acc, r) => ({ ...acc, [healthOf(r, now)]: acc[healthOf(r, now)] + 1 }), { ok: 0, stale: 0, expired: 0, manual: 0 });

  const apiStatus = [
    { name: "YouTube Data API", ok: !!process.env.YOUTUBE_API_KEY },
    { name: "Meta (Facebook Login)", ok: !!process.env.META_APP_ID && !!process.env.META_APP_SECRET },
    { name: "Instagram Login", ok: !!process.env.INSTAGRAM_APP_ID && !!process.env.INSTAGRAM_APP_SECRET },
    { name: "Scheduled sync (cron)", ok: !!process.env.CRON_SECRET },
  ];

  return (
    <div>
      <PageHeader title="Social Integrations" />
      <div className="grid grid-4 mb-16">
        <MetricCard label="Linked Accounts" value={all.length} icon="social" note={`${all.length - counts.manual} connected via API`} />
        <MetricCard label="Syncing Normally" value={counts.ok} icon="checkCircle" />
        <MetricCard label="Stale Syncs" value={counts.stale} icon="clock" note={`No sync in ${STALE_DAYS}+ days`} />
        <MetricCard label="Need Re-authorization" value={counts.expired} icon="warning" note="Token expired" />
      </div>

      <div className="admin-two-col admin-two-col-wide-left">
        <div className="table-wrap">
          <FilterBar
            basePath="/admin/social"
            values={params}
            selects={[
              { name: "platform", label: "Platform", options: PLATFORMS.map((p) => ({ value: p, label: p })) },
              { name: "health", label: "Health", options: (Object.keys(HEALTH_META) as Health[]).map((h) => ({ value: h, label: HEALTH_META[h].label })) },
            ]}
          />
          <DataTable<SocialRow>
            rows={rows}
            emptyTitle="No linked accounts"
            columns={[
              {
                label: "Creator",
                render: (r) => (
                  <Link className="admin-user-cell" href={`/admin/users/${r.creator_id}`}>
                    <span className="cell-primary">{displayName(people.get(r.creator_id))}</span>
                    <span className="text-xs text-muted">
                      {r.platform}
                      {r.handle ? ` · ${r.handle}` : ""}
                    </span>
                  </Link>
                ),
              },
              { label: "Followers", render: (r) => fmtNumber(r.followers ?? 0) },
              { label: "Engagement", render: (r) => `${r.engagement ?? 0}%` },
              { label: "Health", render: (r) => <StatusBadge tone={HEALTH_META[healthOf(r, now)].tone}>{HEALTH_META[healthOf(r, now)].label}</StatusBadge> },
              { label: "Last sync", render: (r) => (r.last_synced_at ? fmtDate(r.last_synced_at) : "—") },
            ]}
          />
          <Pagination basePath="/admin/social" values={params} page={page} pageSize={PAGE_SIZE} total={filtered.length} />
        </div>

        <div>
          <div className="card mb-16">
            <div className="card-header">
              <h3>API Connections</h3>
            </div>
            {apiStatus.map((a) => (
              <div className="partner-row" key={a.name}>
                <span className="text-sm">{a.name}</span>
                <StatusBadge tone={a.ok ? "success" : "neutral"}>{a.ok ? "Configured" : "Not configured"}</StatusBadge>
              </div>
            ))}
            <p className="text-xs text-muted mt-8">Keys are set as server environment variables; they are never shown here.</p>
          </div>
          <div className="card mb-16">
            <div className="card-header">
              <h3>By Platform</h3>
            </div>
            {byPlatform.length === 0 ? (
              <div className="text-sm text-muted">No accounts yet.</div>
            ) : (
              byPlatform.map((p) => (
                <div className="partner-row" key={p.platform}>
                  <div>
                    <div className="pr-name">{p.platform}</div>
                    <div className="text-xs text-muted">
                      {p.accounts} accounts · {p.connected} via API
                    </div>
                  </div>
                  <span className="text-sm fw-600">{fmtNumber(p.followers)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
