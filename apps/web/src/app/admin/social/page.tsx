import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { Donut, Sparkline } from "@/components/admin/AdminCharts";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { PLATFORM_COLORS } from "@/lib/creator-stats";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { Icon, type IconName } from "@/components/icons/Icon";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { PAGE_SIZE, displayName, getProfilesMap, pageFrom, sanitizeSearch } from "@/lib/admin/data";
import { loadUserMetrics, metricsFor } from "@/lib/admin/user-metrics";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import { getLocationScope, intersectIds } from "@/lib/admin/location";
import { fmtDate, fmtNumber, nowMs } from "@/lib/format";

type Search = {
  view?: string;
  q?: string;
  platform?: string;
  health?: string;
  country?: string;
  min_followers?: string;
  sort?: string;
  page?: string;
};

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
  created_at: string;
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

interface CreatorStat {
  id: string;
  followers: number;
  /** Mean engagement across the creator's accounts that report one. */
  engagement: number;
  platforms: string[];
  topPlatform: string | null;
  connected: number;
}

const SORTS = [
  { value: "followers", label: "Most followers" },
  { value: "engagement", label: "Highest engagement" },
  { value: "completed", label: "Most completed collaborations" },
  { value: "rating", label: "Highest rated" },
];
const TIERS = [
  { label: "Under 1K", min: 0, max: 1_000, color: "#94a3b8" },
  { label: "1K – 10K", min: 1_000, max: 10_000, color: "#60a5fa" },
  { label: "10K – 100K", min: 10_000, max: 100_000, color: "#c9a24b" },
  { label: "100K+", min: 100_000, max: Infinity, color: "#34d399" },
];

// Social Analytics — how creators actually perform on their linked platforms
// (reach, engagement, who leads where), plus the health of each connection
// (§4.14 "Administrator — monitor integrations and manage platform
// connectivity"). Access tokens are never selected here.
export default async function AdminSocialPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const view = params.view === "health" ? "health" : "performance";
  const page = pageFrom(params.page);
  const now = nowMs();
  const supabase = await createClient();

  const { data: allRows } = await supabase
    .from("social_accounts")
    .select("id, creator_id, platform, handle, followers, engagement, connected, last_synced_at, token_expires_at, created_at")
    .order("followers", { ascending: false })
    .limit(10000);
  // The top-bar location narrows every number and chart on this page.
  const geo = await getLocationScope();
  let geoCreators: Set<string> | null = null;
  if (geo.country) {
    const { data: inCountry } = await supabase.from("profiles").select("id").eq("account_type", "creator").eq("country", geo.country).limit(5000);
    geoCreators = new Set((inCountry ?? []).map((r) => r.id as string));
    if (geo.ids) geoCreators = new Set(Array.from(geoCreators).filter((x) => geo.ids!.includes(x)));
  }
  const all = ((allRows ?? []) as SocialRow[]).filter((r) => !geoCreators || geoCreators.has(r.creator_id));

  const apiStatus = [
    { name: "YouTube Data API", ok: !!process.env.YOUTUBE_API_KEY },
    { name: "Meta (Facebook Login)", ok: !!process.env.META_APP_ID && !!process.env.META_APP_SECRET },
    { name: "Instagram Login", ok: !!process.env.INSTAGRAM_APP_ID && !!process.env.INSTAGRAM_APP_SECRET },
    { name: "TikTok Login", ok: !!process.env.TIKTOK_CLIENT_KEY && !!process.env.TIKTOK_CLIENT_SECRET },
    { name: "X Login", ok: !!process.env.X_CLIENT_ID && !!process.env.X_CLIENT_SECRET },
    { name: "Scheduled sync (cron)", ok: !!process.env.CRON_SECRET },
  ];
  const counts = all.reduce<Record<Health, number>>((acc, r) => ({ ...acc, [healthOf(r, now)]: acc[healthOf(r, now)] + 1 }), { ok: 0, stale: 0, expired: 0, manual: 0 });

  // ---- per-platform and per-creator roll-ups (shared by both views) ----
  const byPlatform = PLATFORMS.map((p) => {
    const list = all.filter((r) => r.platform === p);
    const withEngagement = list.filter((r) => Number(r.engagement) > 0);
    return {
      platform: p,
      accounts: list.length,
      connected: list.filter((r) => r.connected).length,
      followers: list.reduce((s, r) => s + (r.followers ?? 0), 0),
      engagement: withEngagement.length ? withEngagement.reduce((s, r) => s + Number(r.engagement), 0) / withEngagement.length : 0,
    };
  }).filter((p) => p.accounts > 0);

  const perCreator = new Map<string, SocialRow[]>();
  for (const r of all) perCreator.set(r.creator_id, [...(perCreator.get(r.creator_id) ?? []), r]);
  const stats: CreatorStat[] = Array.from(perCreator, ([id, rows]) => {
    const withEngagement = rows.filter((r) => Number(r.engagement) > 0);
    const top = [...rows].sort((a, b) => (b.followers ?? 0) - (a.followers ?? 0))[0];
    return {
      id,
      followers: rows.reduce((s, r) => s + (r.followers ?? 0), 0),
      engagement: withEngagement.length ? withEngagement.reduce((s, r) => s + Number(r.engagement), 0) / withEngagement.length : 0,
      platforms: rows.map((r) => r.platform),
      topPlatform: top?.platform ?? null,
      connected: rows.filter((r) => r.connected).length,
    };
  });

  const totalReach = all.reduce((s, r) => s + (r.followers ?? 0), 0);
  const engagementRows = all.filter((r) => Number(r.engagement) > 0);
  const avgEngagement = engagementRows.length ? engagementRows.reduce((s, r) => s + Number(r.engagement), 0) / engagementRows.length : 0;

  // ================= Integration health view =================
  if (view === "health") {
    let filtered = all;
    if (params.platform && PLATFORMS.includes(params.platform)) filtered = filtered.filter((r) => r.platform === params.platform);
    if (params.health && params.health in HEALTH_META) filtered = filtered.filter((r) => healthOf(r, now) === params.health);
    const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    const people = await getProfilesMap(rows.map((r) => r.creator_id));

    return (
      <div>
        <PageHeader title="Social Analytics" />
        <ViewTabs view="health" />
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
              hidden={{ view: "health" }}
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
                { label: "Followers", render: (r) => fmtNumber(r.followers ?? 0), align: "right" as const, nowrap: true },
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

  // ================= Performance view =================
  const q = sanitizeSearch(params.q);
  const minFollowers = Number(params.min_followers) || 0;
  const sort = SORTS.some((s) => s.value === params.sort) ? params.sort! : "followers";
  const country = geo.country ?? (COUNTRY_OPTIONS.some((c) => c.code === params.country) ? params.country : undefined);
  const platform = params.platform && PLATFORMS.includes(params.platform) ? params.platform : undefined;

  // Name search and country live on the profile, so resolve them to ids first.
  let allowed: Set<string> | null = null;
  if (q || country) {
    let pq = supabase.from("profiles").select("id").eq("account_type", "creator").limit(5000);
    if (country) pq = pq.eq("country", country);
    if (q) pq = pq.or(`full_name.ilike.%${q}%,username.ilike.%${q}%`);
    const { data } = await pq;
    allowed = new Set((data ?? []).map((r) => r.id as string));
  }
  const metrics = await loadUserMetrics();

  let list = stats.filter((s) => (!allowed || allowed.has(s.id)) && s.followers >= minFollowers && (!platform || s.platforms.includes(platform)));
  const rankBy: Record<string, (s: CreatorStat) => number> = {
    followers: (s) => s.followers,
    engagement: (s) => s.engagement,
    completed: (s) => metricsFor(metrics, s.id).completed,
    rating: (s) => metricsFor(metrics, s.id).rating * 1000 + metricsFor(metrics, s.id).reviews,
  };
  list = [...list].sort((a, b) => rankBy[sort](b) - rankBy[sort](a));
  const pageRows = list.slice((page - 1) * PAGE_SIZE, (page - 1) * PAGE_SIZE + PAGE_SIZE);

  // Leaderboard and charts use everyone, not the current filter.
  const topCreators = [...stats].sort((a, b) => b.followers - a.followers).slice(0, 8);
  const people = await getPublicProfilesByIds([...pageRows.map((r) => r.id), ...topCreators.map((r) => r.id)]);
  const nameOf = (id: string) => {
    const p = people.get(id);
    return p?.full_name || p?.business_name || (p?.username ? `@${p.username}` : "Creator");
  };
  const avatarOf = (id: string) => people.get(id)?.avatarUrl ?? null;

  const tiers = TIERS.map((t) => ({ label: t.label, color: t.color, value: stats.filter((s) => s.followers >= t.min && s.followers < t.max).length }));
  const platformsRanked = [...byPlatform].sort((a, b) => b.followers - a.followers);
  const maxPlatformFollowers = Math.max(1, ...platformsRanked.map((p) => p.followers));
  const colorOf = (p: string) => PLATFORM_COLORS[p] ?? "#94a3b8";
  const maxEngagement = Math.max(0.01, ...byPlatform.map((p) => p.engagement));
  const topFollowers = topCreators[0]?.followers ?? 1;

  // Real history only: how many creators / API connections existed by the end of each of the last 12 months.
  const monthEnds = Array.from({ length: 12 }, (_, i) => new Date(new Date().getFullYear(), new Date().getMonth() - 11 + i + 1, 0, 23, 59, 59).getTime());
  const firstLinked = new Map<string, number>();
  for (const r of all) {
    const t = new Date(r.created_at).getTime();
    if (!firstLinked.has(r.creator_id) || t < firstLinked.get(r.creator_id)!) firstLinked.set(r.creator_id, t);
  }
  const creatorsSpark = monthEnds.map((end) => Array.from(firstLinked.values()).filter((t) => t <= end).length);
  const connectedSpark = monthEnds.map((end) => all.filter((r) => r.connected && new Date(r.created_at).getTime() <= end).length);
  const connectedAccounts = all.length - counts.manual;

  const kpis: { label: string; value: string; note: string; icon: IconName; tone: string; spark?: number[] }[] = [
    { label: "Total Reach", value: fmtNumber(totalReach), note: `Followers across ${all.length} linked account${all.length === 1 ? "" : "s"}`, icon: "creators", tone: "gold" },
    { label: "Avg. Engagement", value: `${avgEngagement.toFixed(2)}%`, note: `${engagementRows.length} account${engagementRows.length === 1 ? "" : "s"} report it`, icon: "heart", tone: "violet" },
    { label: "Creators With Accounts", value: String(stats.length), note: `${all.length} linked accounts`, icon: "link", tone: "green", spark: creatorsSpark },
    { label: "Connected Accounts", value: all.length ? `${Math.round((connectedAccounts / all.length) * 100)}%` : "—", note: `${connectedAccounts} of ${all.length} synced through the API`, icon: "social", tone: "blue", spark: connectedSpark },
  ];

  return (
    <div className="sa">
      <PageHeader title="Social Analytics" />
      <ViewTabs view="performance" />

      <div className="sa-kpis">
        {kpis.map((k, i) => (
          <div className={`sa-kpi tone-${k.tone}`} key={k.label}>
            <span className="sa-kpi-ic">
              <Icon name={k.icon} size={22} />
            </span>
            <div className="sa-kpi-text">
              <small>{k.label}</small>
              <b>{k.value}</b>
              <span>{k.note}</span>
            </div>
            {k.spark && <Sparkline values={k.spark} id={`sa${i}`} />}
          </div>
        ))}
      </div>

      <div className="sa-row sa-row-wide">
        <section className="sa-card">
          <h3>Followers by Platform</h3>
          {platformsRanked.length === 0 ? (
            <div className="text-sm text-muted">No linked accounts yet.</div>
          ) : (
            <div className="sa-plat">
              <div className="sa-plat-chart" role="img" aria-label="Followers by platform">
                {platformsRanked.map((p) => (
                  <div className="sa-plat-col" key={p.platform} title={`${p.platform}: ${p.followers.toLocaleString("en-IN")}`}>
                    <span className="sa-plat-val">{fmtNumber(p.followers)}</span>
                    <span className="sa-plat-bar" style={{ height: `${Math.max(4, (p.followers / maxPlatformFollowers) * 100)}%`, background: `linear-gradient(180deg, ${colorOf(p.platform)}, color-mix(in srgb, ${colorOf(p.platform)} 25%, transparent))` }} />
                    <span className="sa-plat-name">{p.platform}</span>
                  </div>
                ))}
              </div>
              <ul className="sa-legend">
                {platformsRanked.map((p) => (
                  <li key={p.platform}>
                    <span className="dot" style={{ background: colorOf(p.platform) }} />
                    <span className="lbl">{p.platform}</span>
                    <b>{fmtNumber(p.followers)}</b>
                    <span className="pct">{totalReach ? ((p.followers / totalReach) * 100).toFixed(1) : "0"}%</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="sa-card">
          <h3>Avg. Engagement by Platform</h3>
          {byPlatform.filter((p) => p.engagement > 0).length === 0 ? (
            <div className="text-sm text-muted">No engagement figures yet.</div>
          ) : (
            <ul className="sa-eng">
              {[...byPlatform]
                .filter((p) => p.engagement > 0)
                .sort((a, b) => b.engagement - a.engagement)
                .map((p) => (
                  <li key={p.platform}>
                    <span className="sa-eng-ic">
                      <PlatformBadge name={p.platform} iconOnly />
                    </span>
                    <div className="sa-eng-main">
                      <span>{p.platform}</span>
                      <div className="sa-track">
                        <i style={{ width: `${(p.engagement / maxEngagement) * 100}%`, background: colorOf(p.platform) }} />
                      </div>
                    </div>
                    <b>{p.engagement.toFixed(2)}%</b>
                  </li>
                ))}
            </ul>
          )}
        </section>
      </div>

      <div className="sa-row sa-row-even">
        <section className="sa-card">
          <h3>Creators by Audience Size</h3>
          <Donut segments={tiers} centerLabel="creators" />
        </section>

        <section className="sa-card">
          <div className="sa-card-head">
            <h3>Top Creators</h3>
            <small>By total followers</small>
          </div>
          {topCreators.length === 0 ? (
            <div className="text-sm text-muted">No creators yet.</div>
          ) : (
            <ul className="sa-top">
              {topCreators.map((c) => (
                <li key={c.id}>
                  <span className="sa-avatar" style={avatarOf(c.id) ? { backgroundImage: `url('${avatarOf(c.id)}')` } : undefined}>
                    {!avatarOf(c.id) && nameOf(c.id).slice(0, 1).toUpperCase()}
                  </span>
                  <Link href={`/admin/users/${c.id}`} className="sa-top-name">
                    {nameOf(c.id)}
                  </Link>
                  <span className="sa-top-plat">{c.topPlatform && <PlatformBadge name={c.topPlatform} />}</span>
                  <div className="sa-track">
                    <i style={{ width: `${Math.max(3, (c.followers / topFollowers) * 100)}%` }} />
                  </div>
                  <b>{fmtNumber(c.followers)}</b>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="sa-card sa-table">
        <FilterBar
          basePath="/admin/social"
          values={params}
          search={{ placeholder: "Creator name or username" }}
          selects={[
            { name: "platform", label: "Platform", options: PLATFORMS.map((p) => ({ value: p, label: p })) },
            ...(geo.country ? [] : [{ name: "country", label: "Country", options: COUNTRY_OPTIONS.map((c) => ({ value: c.code, label: c.label })) }]),
            {
              name: "min_followers",
              label: "Followers",
              options: [
                { value: "1000", label: "1K+" },
                { value: "10000", label: "10K+" },
                { value: "100000", label: "100K+" },
                { value: "1000000", label: "1M+" },
              ],
            },
            { name: "sort", label: "Sort", options: SORTS },
          ]}
        />
        <DataTable<CreatorStat>
          rows={pageRows}
          emptyTitle="No creators match"
          emptyDesc="Try a different platform or clear the filters."
          columns={[
            {
              label: "Creator",
              render: (r) => (
                <Link className="sa-creator" href={`/admin/users/${r.id}`}>
                  <span className="sa-avatar" style={avatarOf(r.id) ? { backgroundImage: `url('${avatarOf(r.id)}')` } : undefined}>
                    {!avatarOf(r.id) && nameOf(r.id).slice(0, 1).toUpperCase()}
                  </span>
                  <span>
                    <b>{nameOf(r.id)}</b>
                    <small>{r.platforms.join(" · ")}</small>
                  </span>
                </Link>
              ),
            },
            { label: "Followers", render: (r) => <b>{fmtNumber(r.followers)}</b>, align: "right" as const, nowrap: true },
            { label: "Engagement", render: (r) => (r.engagement ? `${r.engagement.toFixed(2)}%` : <span className="text-muted">—</span>) },
            { label: "Top platform", render: (r) => (r.topPlatform ? <PlatformBadge name={r.topPlatform} /> : "—") },
            {
              label: "Rating",
              render: (r) => {
                const m = metricsFor(metrics, r.id);
                return m.reviews ? `${m.rating.toFixed(1)} ★ (${m.reviews})` : <span className="text-muted">—</span>;
              },
            },
            { label: "Connected", render: (r) => `${r.connected} of ${r.platforms.length}` },
            {
              label: "",
              render: (r) => (
                <Link className="btn btn-secondary btn-sm" href={`/admin/users/${r.id}`}>
                  View
                </Link>
              ),
            },
          ]}
        />
        <div className="sa-foot">
          <span>
            Showing {list.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, list.length)} of {list.length}
          </span>
        </div>
        <Pagination basePath="/admin/social" values={params} page={page} pageSize={PAGE_SIZE} total={list.length} />
      </section>
    </div>
  );
}

function ViewTabs({ view }: { view: "performance" | "health" }) {
  return (
    <div className="sa-tabs" role="tablist">
      <Link role="tab" aria-selected={view === "performance"} className={view === "performance" ? "active" : ""} href="/admin/social">
        Performance
      </Link>
      <Link role="tab" aria-selected={view === "health"} className={view === "health" ? "active" : ""} href="/admin/social?view=health">
        Connection Health
      </Link>
    </div>
  );
}
