import Link from "next/link";
import { RichText } from "@/components/ui/RichText";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { Icon } from "@/components/icons/Icon";
import { KeyValueList, SectionCard, StatusBadge } from "@/components/admin/AdminUi";
import { displayName, getProfilesMap, humanize, isUuid } from "@/lib/admin/data";
import { APPLICATION_STATUS_TONE, CAMPAIGN_STATUS_TONE, COLLAB_STAGE_TONE } from "@/lib/admin/status";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { APPLICATION_STATUS_LABEL, CAMPAIGN_TYPE_META, COLLAB_STAGE_LABEL, type ApplicationStatus, type CollabStage } from "@brandgills/shared";
import { getAdminMoney } from "@/lib/admin/money";
import { followerTierLabels } from "@/lib/follower-tiers";
import { getFollowerTiers } from "@/lib/follower-tiers-server";

interface CampaignDetail {
  id: string;
  brand_id: string;
  title: string;
  objective: string | null;
  description: string | null;
  campaign_type: string;
  visibility: string;
  status: string;
  budget: number | null;
  creator_budget: number | null;
  creator_slots: number;
  platforms: string[];
  category: string | null;
  location: string | null;
  follower_tier: string | null;
  execution_mode: string | null;
  start_date: string | null;
  end_date: string | null;
  application_deadline: string | null;
  created_at: string;
  updated_at: string;
}

export default async function AdminCampaignDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { fmtAdmin } = await getAdminMoney();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();

  const { data: campaign } = await supabase.from("campaigns").select("*").eq("id", id).maybeSingle<CampaignDetail>();
  if (!campaign) notFound();

  const [{ data: applications }, { data: collabs }, { data: history }, tiers] = await Promise.all([
    supabase.from("campaign_applications").select("id, creator_id, status, quote, applied_at").eq("campaign_id", id).order("applied_at", { ascending: false }),
    supabase.from("collaborations").select("id, creator_id, stage, amount, created_at").eq("campaign_id", id).order("created_at", { ascending: false }),
    supabase.from("admin_audit_log").select("id, action, notes, created_at").eq("entity_type", "campaign").eq("entity_id", id).order("created_at", { ascending: false }).limit(10),
    getFollowerTiers(),
  ]);
  const appRows = (applications ?? []) as { id: string; creator_id: string; status: ApplicationStatus; quote: number | null; applied_at: string }[];
  const collabRows = (collabs ?? []) as { id: string; creator_id: string; stage: CollabStage; amount: number | null; created_at: string }[];
  const people = await getProfilesMap([campaign.brand_id, ...appRows.map((a) => a.creator_id), ...collabRows.map((c) => c.creator_id)]);

  return (
    <div>
      <PageHeader
        title={campaign.title}
        actions={
          <Link href="/admin/campaigns" className="btn btn-secondary btn-sm">
            <Icon name="chevronLeft" size={13} /> All campaigns
          </Link>
        }
      />

      <div className="admin-two-col">
        <div>
          <SectionCard
            title={campaign.title}
            actions={<StatusBadge tone={CAMPAIGN_STATUS_TONE[campaign.status] ?? "neutral"}>{humanize(campaign.status)}</StatusBadge>}
          >
            <KeyValueList
              items={[
                {
                  label: "Brand",
                  value: (
                    <Link className="link" href={`/admin/users/${campaign.brand_id}`}>
                      {displayName(people.get(campaign.brand_id))}
                    </Link>
                  ),
                },
                { label: "Type", value: CAMPAIGN_TYPE_META[campaign.campaign_type as keyof typeof CAMPAIGN_TYPE_META]?.label ?? humanize(campaign.campaign_type) },
                { label: "Visibility", value: humanize(campaign.visibility) },
                { label: "Budget", value: fmtAdmin(Number(campaign.budget ?? 0)) },
                { label: "Per-creator budget", value: campaign.creator_budget != null ? fmtAdmin(Number(campaign.creator_budget)) : null },
                { label: "Creator slots", value: (campaign as { eligibility?: { open_slots?: boolean } }).eligibility?.open_slots ? "No limit" : campaign.creator_slots },
                { label: "Platforms", value: campaign.platforms?.join(", ") || null },
                { label: "Category", value: campaign.category },
                { label: "Location", value: campaign.location },
                { label: "Follower tier", value: campaign.follower_tier ? (followerTierLabels(tiers)[campaign.follower_tier] ?? humanize(campaign.follower_tier)) : "Any" },
                { label: "Execution", value: humanize(campaign.execution_mode) },
                { label: "Dates", value: campaign.start_date ? `${fmtDate(campaign.start_date)} → ${campaign.end_date ? fmtDate(campaign.end_date) : "open"}` : null },
                { label: "Apply by", value: campaign.application_deadline ? fmtDate(campaign.application_deadline) : null },
                { label: "Created", value: fmtDateTime(campaign.created_at) },
              ]}
            />
            {campaign.description && (
              <div className="form-section">
                <div className="text-sm fw-600 mb-8">Description</div>
                <RichText text={campaign.description} className="text-sm" />
              </div>
            )}
          </SectionCard>

          <SectionCard title={`Applications (${appRows.length})`} flush>
            <DataTable
              rows={appRows}
              emptyTitle="No applications yet"
              columns={[
                {
                  label: "Creator",
                  render: (a) => (
                    <Link className="link" href={`/admin/users/${a.creator_id}`}>
                      {displayName(people.get(a.creator_id))}
                    </Link>
                  ),
                },
                { label: "Quote", render: (a) => (a.quote != null ? fmtAdmin(Number(a.quote)) : "—") },
                { label: "Status", render: (a) => <StatusBadge tone={APPLICATION_STATUS_TONE[a.status] ?? "neutral"}>{APPLICATION_STATUS_LABEL[a.status] ?? a.status}</StatusBadge> },
                { label: "Applied", render: (a) => fmtDate(a.applied_at) },
              ]}
            />
          </SectionCard>

          <SectionCard title={`Collaborations (${collabRows.length})`} flush>
            <DataTable
              rows={collabRows}
              emptyTitle="No collaborations yet"
              columns={[
                {
                  label: "Creator",
                  render: (c) => (
                    <Link className="link" href={`/admin/collaborations/${c.id}`}>
                      {displayName(people.get(c.creator_id))}
                    </Link>
                  ),
                },
                { label: "Stage", render: (c) => <StatusBadge tone={COLLAB_STAGE_TONE[c.stage] ?? "neutral"}>{COLLAB_STAGE_LABEL[c.stage] ?? c.stage}</StatusBadge> },
                { label: "Amount", render: (c) => fmtAdmin(Number(c.amount ?? 0)), align: "right" as const, nowrap: true },
                { label: "Started", render: (c) => fmtDate(c.created_at) },
              ]}
            />
          </SectionCard>
        </div>

        <div>
          <SectionCard title="Moderation">
            <p className="text-xs text-muted mb-12">Re-publish, pause, unpublish, cancel, archive or delete — with an optional refund. The brand is notified.</p>
            <Link href={`/admin/campaigns/${id}/moderate`} className="adm-manage-link">
              <span className="adm-manage-icon">
                <Icon name="flag" size={14} />
              </span>
              <span className="adm-manage-text">
                <b>Change status</b>
                <span>Current: {humanize(campaign.status)}</span>
              </span>
              <Icon name="chevronRight" size={13} />
            </Link>
          </SectionCard>

          <SectionCard title="Admin History">
            {(history ?? []).length === 0 ? (
              <div className="text-sm text-muted">No admin actions on this campaign.</div>
            ) : (
              ((history ?? []) as { id: string; action: string; notes: string | null; created_at: string }[]).map((h) => (
                <div className="partner-row" key={h.id}>
                  <div>
                    <div className="text-sm fw-600">{humanize(h.action.replace(".", " "))}</div>
                    {h.notes && <div className="text-xs">{h.notes}</div>}
                    <div className="text-xs text-muted">{fmtDateTime(h.created_at)}</div>
                  </div>
                </div>
              ))
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
