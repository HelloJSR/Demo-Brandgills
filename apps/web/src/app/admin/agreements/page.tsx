import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { StackCell } from "@/components/ui/cells";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { FilterBar, Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { PAGE_SIZE, dateRange, displayName, getProfilesMap, humanize, pageFrom } from "@/lib/admin/data";
import { getLocationScope } from "@/lib/admin/location";
import { OWNER_JOIN, geoCols, geoWhere } from "@/lib/admin/geo-scope";
import { amountParam, collabIdsForProfiles, matchProfileIds } from "@/lib/admin/filters";
import { AGREEMENT_STATUS_TONE } from "@/lib/admin/status";
import { contractIdFor, fmtDate } from "@/lib/format";
import { getAdminMoney } from "@/lib/admin/money";

type Search = { q?: string; status?: string; signature?: string; min_amount?: string; max_amount?: string; from?: string; to?: string; page?: string };

const STATUSES = ["draft", "pending_review", "pending_signature", "signed", "rejected", "cancelled", "expired"];

interface AgreementRow {
  id: string;
  collaboration_id: string;
  amount: number;
  status: string;
  sent_at: string | null;
  signed_brand_at: string | null;
  signed_creator_at: string | null;
  created_at: string;
  collaborations: { brand_id: string; creator_id: string; created_at: string } | null;
}

// Central agreement repository (§4.8 "Maintain a centralized repository of
// all agreements for future reference, audits, and reporting").
export default async function AdminAgreementsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { fmtAdmin, toAdmin, ADMIN_CURRENCY_CODE, fromAdmin } = await getAdminMoney();
  const params = await searchParams;
  const page = pageFrom(params.page);
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const supabase = await createClient();
  const geo = await getLocationScope();
  // With a country picked, the deal is joined to its brand so the agreement can be filtered by the brand's country.
  const dealCols = geo.country ? "collaborations!inner(brand_id, creator_id, created_at, brand:profiles!brand_id!inner(country))" : "collaborations(brand_id, creator_id, created_at)";

  let query = supabase
    .from("agreements")
    .select(`id, collaboration_id, amount, status, sent_at, signed_brand_at, signed_creator_at, created_at, ${dealCols}`, { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (params.status && STATUSES.includes(params.status)) query = query.eq("status", params.status);
  const minAmount = amountParam(params.min_amount, fromAdmin);
  const maxAmount = amountParam(params.max_amount, fromAdmin);
  if (minAmount != null) query = query.gte("amount", minAmount);
  if (maxAmount != null) query = query.lte("amount", maxAmount);
  if (params.signature === "brand_pending") query = query.is("signed_brand_at", null);
  if (params.signature === "creator_pending") query = query.not("signed_brand_at", "is", null).is("signed_creator_at", null);
  if (params.signature === "both") query = query.not("signed_brand_at", "is", null).not("signed_creator_at", "is", null);
  const partyIds = await matchProfileIds(params.q);
  if (partyIds) query = query.in("collaboration_id", await collabIdsForProfiles(partyIds));
  if (fromIso) query = query.gte("created_at", fromIso);
  if (toIso) query = query.lte("created_at", toIso);
  query = geoWhere(query, geo, "collaborations.brand.country", "collaborations.brand_id");

  const [{ data, count }, { data: statusRows }] = await Promise.all([
    query,
    geoWhere(supabase.from("agreements").select(geoCols("status, amount", "collaborations!inner(brand_id, brand:profiles!brand_id!inner(country))", geo)).limit(10000), geo, "collaborations.brand.country", "collaborations.brand_id"),
  ]);
  const rows = (data ?? []) as unknown as AgreementRow[];
  const people = await getProfilesMap(rows.flatMap((r) => [r.collaborations?.brand_id, r.collaborations?.creator_id]));
  const all = (statusRows ?? []) as { status: string; amount: number }[];
  const signed = all.filter((a) => a.status === "signed");

  return (
    <div>
      <PageHeader
        title="Agreements"
        actions={
          <Link href="/admin/agreements/templates" className="btn btn-gold">
            Agreement Templates
          </Link>
        }
      />
      <div className="grid grid-4 mb-16">
        <MetricCard label="All Agreements" value={all.length} icon="agreement" />
        <MetricCard label="Signed" value={signed.length} icon="checkCircle" note={fmtAdmin(signed.reduce((s, a) => s + Number(a.amount), 0))} />
        <MetricCard label="Awaiting Signature" value={all.filter((a) => a.status === "pending_signature").length} icon="pen" />
        <MetricCard label="Rejected / Cancelled" value={all.filter((a) => ["rejected", "cancelled", "expired"].includes(a.status)).length} icon="warning" />
      </div>

      <div className="table-wrap">
        <FilterBar
          basePath="/admin/agreements"
          values={params}
          dates
          search={{ placeholder: "Brand or creator name" }}
          texts={[
            { name: "min_amount", placeholder: `Min amount (${ADMIN_CURRENCY_CODE})`, type: "number" },
            { name: "max_amount", placeholder: `Max amount (${ADMIN_CURRENCY_CODE})`, type: "number" },
          ]}
          selects={[
            { name: "status", label: "Status", options: STATUSES.map((s) => ({ value: s, label: humanize(s) })) },
            {
              name: "signature",
              label: "Signatures",
              options: [
                { value: "brand_pending", label: "Brand hasn't signed" },
                { value: "creator_pending", label: "Awaiting creator" },
                { value: "both", label: "Signed by both" },
              ],
            },
          ]}
          right={
            <ExportCsvButton
              filename="brandgills-agreements.csv"
              headers={["Contract", "Brand", "Creator", `Amount (${ADMIN_CURRENCY_CODE})`, "Status", "Sent", "Brand signed", "Creator signed", "Created"]}
              rows={rows.map((r) => [
                r.collaborations ? contractIdFor(r.collaboration_id, r.collaborations.created_at) : r.id,
                displayName(people.get(r.collaborations?.brand_id ?? "")),
                displayName(people.get(r.collaborations?.creator_id ?? "")),
                toAdmin(r.amount),
                humanize(r.status),
                r.sent_at ? fmtDate(r.sent_at) : "",
                r.signed_brand_at ? fmtDate(r.signed_brand_at) : "",
                r.signed_creator_at ? fmtDate(r.signed_creator_at) : "",
                fmtDate(r.created_at),
              ])}
            />
          }
        />
        <DataTable<AgreementRow>
          rows={rows}
          emptyTitle="No agreements found"
          columns={[
            {
              label: "Contract",
              render: (r) => (
                <StackCell href={`/admin/collaborations/${r.collaboration_id}`} title={r.collaborations ? contractIdFor(r.collaboration_id, r.collaborations.created_at) : "Agreement"} sub={<>{displayName(people.get(r.collaborations?.brand_id ?? ""))} ↔ {displayName(people.get(r.collaborations?.creator_id ?? ""))}</>} />
              ),
            },
            { label: "Amount", render: (r) => fmtAdmin(Number(r.amount)), align: "right" as const, nowrap: true },
            { label: "Status", render: (r) => <StatusBadge tone={AGREEMENT_STATUS_TONE[r.status] ?? "neutral"}>{humanize(r.status)}</StatusBadge> },
            { label: "Sent", render: (r) => (r.sent_at ? fmtDate(r.sent_at) : "—"), nowrap: true },
            { label: "Brand signed", render: (r) => (r.signed_brand_at ? fmtDate(r.signed_brand_at) : "—"), nowrap: true },
            { label: "Creator signed", render: (r) => (r.signed_creator_at ? fmtDate(r.signed_creator_at) : "—"), nowrap: true },
          ]}
        />
        <Pagination basePath="/admin/agreements" values={params} page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
      </div>
    </div>
  );
}
