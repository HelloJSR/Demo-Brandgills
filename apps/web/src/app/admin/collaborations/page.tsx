import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { PAGE_SIZE, dateRange, displayName, getProfilesMap, pageFrom } from "@/lib/admin/data";
import { COLLAB_STAGE_TONE } from "@/lib/admin/status";
import { fmtDate, fmtAdmin, toAdmin, ADMIN_CURRENCY_CODE } from "@/lib/format";
import { COLLAB_STAGES, COLLAB_STAGE_LABEL, type CollabStage } from "@brandgills/shared";

type Search = { stage?: string; from?: string; to?: string; page?: string };

interface CollabRow {
  id: string;
  brand_id: string;
  creator_id: string;
  campaign_id: string | null;
  stage: CollabStage;
  amount: number | null;
  platform: string | null;
  deadline: string | null;
  created_at: string;
  updated_at: string;
}

export default async function AdminCollaborationsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const page = pageFrom(params.page);
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const supabase = await createClient();

  let query = supabase
    .from("collaborations")
    .select("id, brand_id, creator_id, campaign_id, stage, amount, platform, deadline, created_at, updated_at", { count: "exact" })
    .order("updated_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (params.stage && (COLLAB_STAGES as readonly string[]).includes(params.stage)) query = query.eq("stage", params.stage);
  if (fromIso) query = query.gte("created_at", fromIso);
  if (toIso) query = query.lte("created_at", toIso);

  const [{ data, count }, { data: stageRows }] = await Promise.all([query, supabase.from("collaborations").select("stage, amount").limit(10000)]);
  const rows = (data ?? []) as CollabRow[];
  const people = await getProfilesMap(rows.flatMap((r) => [r.brand_id, r.creator_id]));

  const all = (stageRows ?? []) as { stage: string; amount: number | null }[];
  const escrowStages = ["escrow_funded", "content_creation", "content_submission", "review", "revision", "approval"];
  const inEscrow = all.filter((c) => escrowStages.includes(c.stage));
  const done = all.filter((c) => ["payment", "completion", "rating"].includes(c.stage));
  const disputedLike = all.filter((c) => c.stage === "revision").length;

  return (
    <div>
      <PageHeader title="Collaborations" />
      <div className="grid grid-4 mb-16">
        <MetricCard label="All Collaborations" value={all.length} icon="collab" />
        <MetricCard label="Escrow Held" value={fmtAdmin(inEscrow.reduce((s, c) => s + Number(c.amount ?? 0), 0))} icon="lock" note={`${inEscrow.length} in progress`} />
        <MetricCard label="Completed" value={done.length} icon="checkCircle" note={fmtAdmin(done.reduce((s, c) => s + Number(c.amount ?? 0), 0))} />
        <MetricCard label="In Revision" value={disputedLike} icon="warning" note="Watch for disputes" />
      </div>

      <div className="table-wrap">
        <FilterBar
          basePath="/admin/collaborations"
          values={params}
          dates
          selects={[{ name: "stage", label: "Stage", options: COLLAB_STAGES.map((s) => ({ value: s, label: COLLAB_STAGE_LABEL[s] })) }]}
          right={
            <ExportCsvButton
              filename="brandgills-collaborations.csv"
              headers={["Brand", "Creator", "Stage", `Amount (${ADMIN_CURRENCY_CODE})`, "Platform", "Deadline", "Created"]}
              rows={rows.map((r) => [
                displayName(people.get(r.brand_id)),
                displayName(people.get(r.creator_id)),
                COLLAB_STAGE_LABEL[r.stage] ?? r.stage,
                toAdmin(r.amount),
                r.platform ?? "",
                r.deadline ?? "",
                fmtDate(r.created_at),
              ])}
            />
          }
        />
        <DataTable<CollabRow>
          rows={rows}
          emptyTitle="No collaborations found"
          columns={[
            {
              label: "Brand → Creator",
              render: (r) => (
                <Link href={`/admin/collaborations/${r.id}`} className="admin-user-cell">
                  <span className="cell-primary">{displayName(people.get(r.brand_id))}</span>
                  <span className="text-xs text-muted">→ {displayName(people.get(r.creator_id))}</span>
                </Link>
              ),
            },
            { label: "Stage", render: (r) => <StatusBadge tone={COLLAB_STAGE_TONE[r.stage] ?? "neutral"}>{COLLAB_STAGE_LABEL[r.stage] ?? r.stage}</StatusBadge> },
            { label: "Amount", render: (r) => fmtAdmin(Number(r.amount ?? 0)) },
            { label: "Platform", render: (r) => r.platform || "—" },
            { label: "Deadline", render: (r) => (r.deadline ? fmtDate(r.deadline) : "—") },
            { label: "Updated", render: (r) => fmtDate(r.updated_at) },
            {
              label: "",
              render: (r) => (
                <Link href={`/admin/collaborations/${r.id}`} className="btn btn-secondary btn-sm">
                  Open
                </Link>
              ),
            },
          ]}
        />
        <Pagination basePath="/admin/collaborations" values={params} page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
      </div>
    </div>
  );
}
