import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { DataTable } from "@/components/ui/DataTable";
import { Icon } from "@/components/icons/Icon";
import { ActionForm } from "@/components/admin/ActionForm";
import { SectionCard, StatusBadge } from "@/components/admin/AdminUi";
import { displayName, getProfilesMap, humanize } from "@/lib/admin/data";
import { getPlatformSettings } from "@/lib/platform-settings";
import { fmtDateTime, nowMs } from "@/lib/format";
import { savePlatformSettings } from "../settings/actions";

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
export default async function AdminAiUsagePage() {
  const supabase = await createClient();
  const since = new Date(nowMs() - 30 * 86_400_000).toISOString();
  const [settings, { data }] = await Promise.all([
    getPlatformSettings(),
    supabase.from("ai_usage_logs").select("id, profile_id, tool, provider, model, credits_used, tokens_used, status, created_at").gte("created_at", since).order("created_at", { ascending: false }).limit(5000),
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
      <PageHeader title="AI Usage" />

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
                { label: "Generations", render: ([, v]) => v.calls },
                { label: "Credits", render: ([, v]) => v.credits },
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
                    <Link className="link" href={`/admin/users/${id}`}>
                      {displayName(people.get(id))}
                    </Link>
                  ),
                },
                { label: "Generations", render: ([, n]) => n },
              ]}
            />
          </SectionCard>
          <SectionCard title="Latest Activity" flush>
            <DataTable<UsageRow>
              rows={rows.slice(0, 25)}
              emptyTitle="No AI usage yet"
              columns={[
                { label: "When", render: (r) => fmtDateTime(r.created_at) },
                { label: "User", render: (r) => displayName(people.get(r.profile_id)) },
                { label: "Tool", render: (r) => humanize(r.tool) },
                { label: "Model", render: (r) => r.model || "—" },
                { label: "Credits", render: (r) => r.credits_used },
                { label: "Result", render: (r) => <StatusBadge tone={r.status === "success" ? "success" : "danger"}>{humanize(r.status)}</StatusBadge> },
              ]}
            />
          </SectionCard>
        </div>

        <div>
          <SectionCard title="Providers, Costs & Limits">
            <ActionForm action={savePlatformSettings.bind(null, "ai")} submitLabel="Save AI settings">
              <label className="checkbox-row mb-12">
                <input type="checkbox" name="enabled" defaultChecked={settings.ai.enabled} /> AI tools enabled for users
              </label>
              <div className="field">
                <label>Provider</label>
                <select name="provider" defaultValue={settings.ai.provider}>
                  <option value="openai">OpenAI</option>
                  <option value="gemini">Google Gemini</option>
                  <option value="anthropic">Anthropic Claude</option>
                </select>
              </div>
              <div className="field">
                <label>Text model</label>
                <input name="text_model" defaultValue={settings.ai.text_model} />
              </div>
              <div className="field-grid admin-compact-grid">
                <div className="field">
                  <label>Image model</label>
                  <input name="image_model" defaultValue={settings.ai.image_model} />
                </div>
                <div className="field">
                  <label>Video model</label>
                  <input name="video_model" defaultValue={settings.ai.video_model} />
                </div>
              </div>
              <div className="field-grid admin-compact-grid">
                <div className="field">
                  <label>Credits / text generation</label>
                  <input name="credits_per_text" type="number" min="0" defaultValue={settings.ai.credits_per_text} />
                </div>
                <div className="field">
                  <label>Credits / image</label>
                  <input name="credits_per_image" type="number" min="0" defaultValue={settings.ai.credits_per_image} />
                </div>
                <div className="field">
                  <label>Credits / video</label>
                  <input name="credits_per_video" type="number" min="0" defaultValue={settings.ai.credits_per_video} />
                </div>
                <div className="field">
                  <label>Free generations / month</label>
                  <input name="free_monthly_limit" type="number" min="0" defaultValue={settings.ai.free_monthly_limit} />
                </div>
              </div>
              <div className="hint mb-12">Members get their plan&apos;s AI limit instead (set per plan under Membership Plans).</div>
            </ActionForm>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
