import Link from "next/link";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { dateRange } from "@/lib/admin/data";
import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { requirementsFor, uploadedDocs, missingRequired, type UploadedDoc } from "@/lib/verification";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { DetailList, DetailSection } from "@/components/ui/DrawerRow";
import { ActionForm } from "@/components/admin/ActionForm";
import { FilterBar, StatusBadge } from "@/components/admin/AdminUi";
import { Icon } from "@/components/icons/Icon";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import { getLocationScope, intersectIds } from "@/lib/admin/location";
import { approveVerificationAction, rejectVerificationAction, setVerificationDocStatus } from "./actions";

interface Row {
  profileId: string;
  name: string;
  country: string | null;
  submittedAt: string;
  docs: UploadedDoc[];
  missing: string[];
  legacyNumber: string | null;
  legacyUrl: string | null;
}

const DOC_TONE: Record<UploadedDoc["status"], string> = { submitted: "info", approved: "success", rejected: "danger" };

export default async function AdminVerificationsPage({ searchParams }: { searchParams: Promise<{ q?: string; country?: string; docs?: string; from?: string; to?: string; range?: string }> }) {
  const params = await searchParams;
  const geo = await getLocationScope();
  const countryFilter = geo.country ?? params.country;
  await requireRole("admin");
  const supabase = await createClient();

  const { data: pending } = await supabase
    .from("creator_profiles")
    .select("profile_id, license_number, license_document_url, updated_at")
    .eq("verification_status", "pending")
    .order("updated_at", { ascending: true });
  const list = pending ?? [];
  const ids = list.map((r) => r.profile_id);
  const [profileById, { data: countries }] = await Promise.all([
    getPublicProfilesByIds(ids),
    ids.length ? supabase.from("profiles").select("id, country").in("id", ids) : Promise.resolve({ data: [] }),
  ]);
  const countryOf = new Map(((countries ?? []) as { id: string; country: string | null }[]).map((c) => [c.id, c.country]));

  const allRows: Row[] = await Promise.all(
    list.map(async (r) => {
      const country = countryOf.get(r.profile_id) ?? null;
      const [docs, reqs] = await Promise.all([uploadedDocs(r.profile_id, "creator"), requirementsFor("creator", country)]);
      // Submissions from before country-wise documents: one licence file.
      let legacyUrl: string | null = null;
      if (!docs.length && r.license_document_url) {
        const { data } = await supabase.storage.from("creator-licenses").createSignedUrl(r.license_document_url, 600);
        legacyUrl = data?.signedUrl ?? null;
      }
      const p = profileById.get(r.profile_id);
      return {
        profileId: r.profile_id,
        name: p?.full_name || p?.business_name || p?.username || "Creator",
        country,
        submittedAt: r.updated_at,
        docs,
        missing: missingRequired(reqs, docs).map((m) => m.label),
        legacyNumber: docs.length ? null : r.license_number,
        legacyUrl,
      };
    }),
  );
  const { fromIso, toIso } = dateRange(params.from, params.to);
  const needle = (params.q ?? "").trim().toLowerCase();
  const rows = allRows.filter(
    (r) =>
      (!needle || r.name.toLowerCase().includes(needle)) &&
      (!countryFilter || r.country === countryFilter) &&
      (!fromIso || r.submittedAt >= fromIso) &&
      (!toIso || r.submittedAt <= toIso) &&
      (!geo.ids || geo.ids.includes(r.profileId)) &&
      (params.docs !== "complete" || r.missing.length === 0) &&
      (params.docs !== "missing" || r.missing.length > 0),
  );
  const countryName = (c: string | null) => COUNTRY_OPTIONS.find((x) => x.code === c)?.label ?? "—";

  return (
    <div>
      <PageHeader
        title="Creator Verifications"
        sub="Review the documents creators uploaded for their country and approve the Verified Creator badge."
        actions={
          <Link href="/admin/verifications/requirements" className="btn btn-secondary">
            <Icon name="settings" size={15} /> Document requirements
          </Link>
        }
      />
      <div className="table-wrap mb-16">
        <FilterBar
          basePath="/admin/verifications"
          values={params}
          dates
          search={{ placeholder: "Creator name" }}
          selects={[
            ...(geo.country ? [] : [{ name: "country", label: "Country", options: COUNTRY_OPTIONS.map((c) => ({ value: c.code, label: c.label })) }]),
            {
              name: "docs",
              label: "Documents",
              options: [
                { value: "complete", label: "All required uploaded" },
                { value: "missing", label: "Something missing" },
              ],
            },
          ]}
          right={<ExportCsvButton filename="brandgills-creator-verifications.csv" headers={["Creator", "Country", "Submitted", "Documents", "Missing"]} rows={rows.map((r) => [r.name, countryName(r.country), r.submittedAt.slice(0, 10), r.docs.length, r.missing.join("; ")])} />}
        />
      </div>
      <div className="card">
        <DataTable<Row>
          rows={rows}
          emptyTitle="No pending verifications"
          emptyDesc="Creators who submit their documents show up here."
          columns={[
            {
              label: "Creator",
              render: (r) => (
                <div className="admin-user-cell">
                  <Link className="cell-primary link" href={`/admin/users/${r.profileId}`}>
                    {r.name}
                  </Link>
                  <span className="text-xs text-muted">{countryName(r.country)}</span>
                </div>
              ),
            },
            { label: "Submitted", render: (r) => fmtDate(r.submittedAt), nowrap: true },
            {
              label: "Documents",
              render: (r) =>
                r.docs.length ? (
                  <span>
                    {r.docs.length} uploaded{r.missing.length ? <span className="text-danger"> · {r.missing.length} required missing</span> : ""}
                  </span>
                ) : (
                  <span className="text-muted">Old licence upload</span>
                ),
            },
            {
              label: "",
              render: (r) => (
                <div className="admin-inline-actions">
                  <ActionForm action={approveVerificationAction.bind(null, r.profileId)} submitLabel="Approve" inline confirmMessage={`Approve ${r.name} as a Verified Creator?`} />
                </div>
              ),
            },
          ]}
          drawer={(r) => ({
            title: r.name,
            sub: <span>{countryName(r.country)} · submitted {fmtDate(r.submittedAt)}</span>,
            body: (
              <>
                {r.missing.length > 0 && <div className="auth-error mb-12">Missing required: {r.missing.join(", ")}</div>}
                <DetailSection title="Documents">
                  {r.docs.length === 0 ? (
                    <DetailList
                      items={[
                        { label: "License number", value: r.legacyNumber ?? "—" },
                        {
                          label: "File",
                          value: r.legacyUrl ? (
                            <a className="link" href={r.legacyUrl} target="_blank" rel="noreferrer noopener">
                              View document
                            </a>
                          ) : (
                            "—"
                          ),
                        },
                      ]}
                    />
                  ) : (
                    <div className="vd-review">
                      {r.docs.map((d) => (
                        <div className="vd-review-row" key={d.id}>
                          <div className="vd-review-main">
                            <b>{d.label}</b>
                            <small>
                              {d.number ? `No. ${d.number} · ` : ""}
                              {fmtDate(d.uploadedAt)}
                            </small>
                            {d.reviewNote && d.status === "rejected" && <small className="text-danger">{d.reviewNote}</small>}
                          </div>
                          <StatusBadge tone={DOC_TONE[d.status]}>{d.status}</StatusBadge>
                          {d.url && (
                            <a className="btn btn-secondary btn-sm" href={d.url} target="_blank" rel="noreferrer noopener">
                              <Icon name="eye" size={12} /> View
                            </a>
                          )}
                          {d.status !== "approved" && <ActionForm action={setVerificationDocStatus.bind(null, d.id, "approved")} submitLabel="OK" submitClassName="btn btn-ghost btn-sm" inline />}
                          {d.status !== "rejected" && (
                            <ActionForm action={setVerificationDocStatus.bind(null, d.id, "rejected")} submitLabel="Reject" submitClassName="btn btn-ghost btn-sm" inline>
                              <input name="note" placeholder="Why?" className="admin-input-sm" />
                            </ActionForm>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </DetailSection>
                <DetailSection title="Decision">
                  <div className="drw-actions" style={{ marginTop: 0 }}>
                    <ActionForm action={approveVerificationAction.bind(null, r.profileId)} submitLabel="Approve — Verified Creator" inline />
                    <ActionForm
                      action={rejectVerificationAction.bind(null, r.profileId)}
                      submitLabel="Reject"
                      submitClassName="btn btn-secondary btn-sm"
                      inline
                      confirmMessage="Reject this verification? The creator is told the reason and can resubmit."
                    >
                      <input name="reason" placeholder="Reason (shown to the creator)" className="admin-input-sm" style={{ width: 220 }} />
                    </ActionForm>
                  </div>
                </DetailSection>
              </>
            ),
          })}
        />
      </div>
    </div>
  );
}
