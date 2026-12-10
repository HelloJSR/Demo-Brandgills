import Link from "next/link";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { DataTable } from "@/components/ui/DataTable";
import { DateCell, PersonCell } from "@/components/ui/cells";
import { Icon } from "@/components/icons/Icon";
import { SectionCard, StatusBadge, FilterBar } from "@/components/admin/AdminUi";
import { displayName, getProfilesMap, humanize, dateRange } from "@/lib/admin/data";
import { getLocationScope } from "@/lib/admin/location";
import { OWNER_JOIN, geoCols, geoWhere } from "@/lib/admin/geo-scope";
import { getPlatformSettings } from "@/lib/platform-settings";
import { imageProviderOf, videoProviderOf } from "@/lib/ai";
import { fmtDateTime, nowMs } from "@/lib/format";

interface UsageRow {
  id: string;
  profile_id: string;
  tool: string;
  provider: string | null;
  model: string | null;
  credits_used: number;
  tokens_used: number | null;
  status: string;
  created_at: string;
}

// AI monitoring & configuration (§4.12 "Administrator — configure AI usage
// limits, monitor consumption, and manage AI service providers"; §4.18).
type Search = { from?: string; to?: string; range?: string };

export default async function AdminAiUsagePage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const supabase = await createClient();
  const geo = await getLocationScope();
  const since = new Date(nowMs() - 30 * 86_400_000).toISOString();
  const [settings, { data }] = await Promise.all([
    getPlatformSettings(),
    geoWhere(
      supabase.from("ai_usage_logs").select(geoCols("id, profile_id, tool, provider, model, credits_used, tokens_used, status, created_at", OWNER_JOIN, geo)).gte("created_at", fromIso ?? since).lte("created_at", toIso ?? "2100-01-01T00:00:00.000Z").order("created_at", { ascending: false }).limit(5000),
      geo,
      "profiles.country",
      "profile_id",
    ),
  ]);
  const rows = (data ?? []) as UsageRow[];

  const byTool = Object.entries(
    rows.reduce<Record<string, { calls: number; credits: number }>>((acc, r) => {
      const t = (acc[r.tool] ??= { calls: 0, credits: 0 });
      t.calls += 1;
      t.credits += r.credits_used ?? 0;
      return acc;
    }, {}),
  ).sort((a, b) => b[1].calls - a[1].calls);
  const byUser = Object.entries(
    rows.reduce<Record<string, number>>((acc, r) => {
      acc[r.profile_id] = (acc[r.profile_id] ?? 0) + 1;
      return acc;
    }, {}),
  )
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);
  const people = await getProfilesMap([...byUser.map(([id]) => id), ...rows.slice(0, 25).map((r) => r.profile_id)]);
  const failed = rows.filter((r) => r.status === "failed").length;
  const providerKey = !!process.env.OPENAI_API_KEY || !!process.env.GEMINI_API_KEY || !!process.env.ANTHROPIC_API_KEY;

  return (
    <div>
      <PageHeader title="AI Usage" sub={fromIso || toIso ? "For the dates you picked." : "The last 30 days. Pick dates to look further back."} />
      <div className="table-wrap mb-16">
        <FilterBar
          basePath="/admin/ai-usage"
          values={params}
          dates
          right={
            <ExportCsvButton
              filename="brandgills-ai-usage.csv"
              headers={["Date", "User", "Tool", "Provider", "Model", "Credits", "Tokens", "Status"]}
              rows={rows.map((r) => [r.created_at.slice(0, 10), displayName(people.get(r.profile_id)), r.tool, r.provider ?? "", r.model ?? "", r.credits_used ?? 0, r.tokens_used ?? 0, r.status])}
            />
          }
        />
      </div>

      {!providerKey && (
        <div className="alert-banner warning mb-16">
          <Icon name="info" size={15} />
          <span>
            No AI provider key is configured yet, so the AI Content Studio is still &ldquo;Coming Soon&rdquo; in both portals. Usage will appear here as soon
            as it goes live — every generation is logged with its credits.
          </span>
        </div>
      )}

      <div className="grid grid-4 mb-16">
        <MetricCard label="Generations (30 days)" value={rows.length} icon="ai" />
        <MetricCard label="Credits Consumed" value={rows.reduce((s, r) => s + (r.credits_used ?? 0), 0)} icon="target" />
        <MetricCard label="Active AI Users" value={new Set(rows.map((r) => r.profile_id)).size} icon="users" />
        <MetricCard label="Failed Calls" value={failed} icon="warning" note={rows.length ? `${Math.round((failed / rows.length) * 100)}% failure rate` : "—"} />
      </div>

      <div className="admin-two-col">
        <div>
          <SectionCard title="Usage by Tool" flush>
            <DataTable
              rows={byTool}
              emptyTitle="No AI usage yet"
              columns={[
                { label: "Tool", render: ([tool]) => humanize(tool) },
                { label: "Generations", render: ([, v]) => v.calls, align: "right" as const, nowrap: true },
                { label: "Credits", render: ([, v]) => v.credits, align: "right" as const, nowrap: true },
              ]}
            />
          </SectionCard>
          <SectionCard title="Top Users (30 days)" flush>
            <DataTable
              rows={byUser}
              emptyTitle="No AI usage yet"
              columns={[
                {
                  label: "User",
                  render: ([id]) => (
                    <PersonCell href={`/admin/users/${id}`} name={displayName(people.get(id))} avatarUrl={people.get(id)?.avatar_url} />
                  ),
                },
                { label: "Generations", render: ([, n]) => n, align: "right" as const, nowrap: true },
              ]}
            />
          </SectionCard>
          <SectionCard title="Latest Activity" flush>
            <DataTable<UsageRow>
              rows={rows.slice(0, 25)}
              emptyTitle="No AI usage yet"
              columns={[
                { label: "When", render: (r) => <DateCell value={r.created_at} />, nowrap: true },
                { label: "User", render: (r) => <PersonCell href={`/admin/users/${r.profile_id}`} name={displayName(people.get(r.profile_id))} avatarUrl={people.get(r.profile_id)?.avatar_url} /> },
                { label: "Tool", render: (r) => humanize(r.tool) },
                { label: "Model", render: (r) => r.model || "—" },
                { label: "Credits", render: (r) => r.credits_used, align: "right" as const, nowrap: true },
                { label: "Result", render: (r) => <StatusBadge tone={r.status === "success" ? "success" : "danger"}>{humanize(r.status)}</StatusBadge> },
              ]}
            />
          </SectionCard>
        </div>

        <div>
          <SectionCard
            title="Providers, Costs & Limits"
            actions={
              <Link href="/admin/ai-usage/settings" className="btn btn-secondary btn-sm">
                <Icon name="edit" size={13} /> Edit
              </Link>
            }
          >
            <div className="adm-summary-rows">
              <div>
                <span>AI tools</span>
                <b>{settings.ai.enabled ? "Enabled" : "Disabled"}</b>
              </div>
              <div>
                <span>Provider</span>
                <b>{humanize(settings.ai.provider)}</b>
              </div>
              <div>
                <span>Text model</span>
                <b>{settings.ai.text_model || "—"}</b>
              </div>
              <div>
                <span>Image model</span>
                <b>
                  {settings.ai.image_model || "—"} <small className="text-muted">({imageProviderOf(settings) === "openai" ? "OpenAI" : "Google"})</small>
                </b>
              </div>
              <div>
                <span>Video model</span>
                <b>
                  {settings.ai.video_model || "—"} <small className="text-muted">({videoProviderOf(settings) === "kling" ? "Kling AI" : videoProviderOf(settings) === "veo" ? "Google Veo" : "not set up"})</small>
                </b>
              </div>
              <div>
                <span>Per-tool prices</span>
                <b>
                  <Link className="link" href="/admin/access">
                    Access Control →
                  </Link>
                </b>
              </div>
              <div>
                <span>Free generations / month</span>
                <b>{settings.ai.free_monthly_limit}</b>
              </div>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
