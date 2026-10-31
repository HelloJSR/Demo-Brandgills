import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { DetailList, DetailSection } from "@/components/ui/DrawerRow";
import { Icon } from "@/components/icons/Icon";
import { ActionForm } from "@/components/admin/ActionForm";
import { missingRequired, requirementsFor, uploadedDocs } from "@/lib/verification";
import { setVerificationDocStatus } from "../verifications/actions";
import { FilterBar, StatusBadge } from "@/components/admin/AdminUi";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import { sanitizeSearch, dateRange } from "@/lib/admin/data";
import { getLocationScope, intersectIds } from "@/lib/admin/location";
import { accountLabel, displayName, getEmailsMap } from "@/lib/admin/data";
import { fmtDate, fmtDateTime, fmtRelativeTime } from "@/lib/format";
import { changeAccountStatus, requestMoreInfo } from "../users/actions";
import type { AccountType } from "@brandgills/shared";

interface PendingRow {
  id: string;
  account_type: AccountType;
  full_name: string | null;
  business_name: string | null;
  username: string | null;
  mobile: string | null;
  category: string | null;
  country?: string | null;
  status_reason: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

// Business verification queue (proposal §4.1 / §4.4): brand and agency
// accounts land in pending_approval after e-mail OTP and stay locked out
// until an admin reviews them here.
export default async function AdminApprovalsPage({ searchParams }: { searchParams: Promise<{ q?: string; type?: string; country?: string; order?: string; from?: string; to?: string; range?: string }> }) {
  const params = await searchParams;
  const q = sanitizeSearch(params.q);
  const geo = await getLocationScope();
  const supabase = await createClient();
  let pending = supabase
    .from("profiles")
    .select("id, account_type, full_name, business_name, username, mobile, category, status_reason, metadata, created_at, country")
    .eq("status", "pending_approval")
    .order("created_at", { ascending: params.order !== "newest" })
    .limit(50);
  const { fromIso, toIso } = dateRange(params.from, params.to);
  if (fromIso) pending = pending.gte("created_at", fromIso);
  if (toIso) pending = pending.lte("created_at", toIso);
  if (params.type === "brand" || params.type === "agency") pending = pending.eq("account_type", params.type);
  const country = geo.country ?? (COUNTRY_OPTIONS.some((c) => c.code === params.country) ? params.country : undefined);
  if (country) pending = pending.eq("country", country);
  if (geo.ids) pending = pending.in("id", geo.ids);
  if (q) pending = pending.or(`full_name.ilike.%${q}%,business_name.ilike.%${q}%,username.ilike.%${q}%,mobile.ilike.%${q}%`);
  const { data } = await pending;

  const rows = (data ?? []) as PendingRow[];
  const ids = rows.map((r) => r.id);
  const [emails, { data: docs }, { data: brandProfiles }] = await Promise.all([
    getEmailsMap(ids),
    ids.length ? supabase.from("brand_documents").select("id, brand_id, name, file_path").in("brand_id", ids) : Promise.resolve({ data: [] }),
    ids.length ? supabase.from("brand_profiles").select("profile_id, website").in("profile_id", ids) : Promise.resolve({ data: [] }),
  ]);

  const docsByBrand = new Map<string, { id: string; name: string; url: string | null }[]>();
  for (const d of (docs ?? []) as { id: string; brand_id: string; name: string; file_path: string }[]) {
    const { data: signed } = await supabase.storage.from("brand-documents").createSignedUrl(d.file_path, 600);
    const list = docsByBrand.get(d.brand_id) ?? [];
    list.push({ id: d.id, name: d.name, url: signed?.signedUrl ?? null });
    docsByBrand.set(d.brand_id, list);
  }
  // Country-wise verification documents (migration 0052).
  const verification = new Map(
    await Promise.all(
      rows.map(async (row) => {
        const country = (row as unknown as { country?: string | null }).country ?? null;
        const [docs, reqs] = await Promise.all([uploadedDocs(row.id, "brand"), requirementsFor("brand", country)]);
        return [row.id, { docs, missing: missingRequired(reqs, docs).map((m) => m.label) }] as const;
      }),
    ),
  );
  const websiteById = new Map(((brandProfiles ?? []) as { profile_id: string; website: string | null }[]).map((b) => [b.profile_id, b.website]));

  return (
    <div>
      <PageHeader title="Brand Verification" />
      <div className="table-wrap mb-16">
        <FilterBar
          basePath="/admin/approvals"
          values={params}
          search={{ placeholder: "Business name, username or mobile" }}
          dates
          selects={[
            { name: "type", label: "Type", options: [{ value: "brand", label: "Brand" }, { value: "agency", label: "Agency" }] },
            ...(geo.country ? [] : [{ name: "country", label: "Country", options: COUNTRY_OPTIONS.map((c) => ({ value: c.code, label: c.label })) }]),
            { name: "order", label: "Order", options: [{ value: "newest", label: "Newest first" }] },
          ]}
        />
      </div>
      <div className="card">
        <DataTable<PendingRow>
          rows={rows}
          emptyTitle="Nothing waiting for approval"
          emptyDesc="New brand and agency registrations will appear here after they verify their e-mail."
          columns={[
            {
              label: "Business",
              render: (r) => (
                <div className="admin-user-cell">
                  <Link className="cell-primary link" href={`/admin/users/${r.id}`}>
                    {displayName(r)}
                  </Link>
                  <span className="text-xs text-muted">{r.full_name && r.business_name ? `Contact: ${r.full_name}` : r.category || "No category"}</span>
                </div>
              ),
            },
            { label: "Type", render: (r) => accountLabel(r) },
            {
              label: "Contact",
              render: (r) => (
                <div className="admin-user-cell">
                  <span className="text-sm">{emails.get(r.id) ?? "—"}</span>
                  <span className="text-xs text-muted">{r.mobile || "—"}</span>
                </div>
              ),
            },
            { label: "Country", render: (r) => COUNTRY_OPTIONS.find((c) => c.code === r.country)?.label ?? "—" },
            {
              label: "Registered",
              render: (r) => (
                <div className="admin-user-cell">
                  <span className="text-sm">{fmtDate(r.created_at)}</span>
                  <span className="text-xs text-muted">{fmtRelativeTime(r.created_at)}</span>
                </div>
              ),
            },
            {
              label: "Documents",
              render: (r) => {
                const v = verification.get(r.id);
                if (!v) return "—";
                return (
                  <div className="admin-user-cell">
                    <span className="text-sm">{v.docs.length} uploaded</span>
                    {v.missing.length > 0 ? <span className="text-xs text-danger">{v.missing.length} required missing</span> : v.docs.length > 0 ? <span className="text-xs text-muted">All required present</span> : null}
                  </div>
                );
              },
            },
            {
              label: "Status",
              render: (r) => (
                <div className="admin-user-cell">
                  <StatusBadge tone="warning">Pending approval</StatusBadge>
                  {r.status_reason && <span className="text-xs text-muted">Info requested</span>}
                </div>
              ),
            },
            {
              label: "",
              render: (r) => (
                <div className="admin-inline-actions">
                  <ActionForm action={changeAccountStatus.bind(null, r.id, "approve")} submitLabel="Approve" inline confirmMessage={`Approve ${displayName(r)}?`} />
                </div>
              ),
            },
          ]}
          drawer={(r) => {
            const docsFor = docsByBrand.get(r.id) ?? [];
            const website = websiteById.get(r.id);
            const v = verification.get(r.id);
            return {
              title: displayName(r),
              avatar: displayName(r),
              badge: <StatusBadge tone="warning">Pending approval</StatusBadge>,
              sub: (
                <span>
                  {accountLabel(r)} · registered {fmtDateTime(r.created_at)}
                </span>
              ),
              footer: (
                <div className="drw-decision">
                  <div className="drw-decision-title">Decision</div>
                  <ActionForm action={changeAccountStatus.bind(null, r.id, "approve")} submitLabel="Approve this account" submitClassName="btn btn-gold" inline />
                  <ActionForm action={requestMoreInfo.bind(null, r.id)} submitLabel="Request info" submitClassName="btn btn-secondary btn-sm" inline>
                    <input name="note" placeholder="What's missing? (sent to the brand)" />
                  </ActionForm>
                  <ActionForm
                    action={changeAccountStatus.bind(null, r.id, "reject")}
                    submitLabel="Reject"
                    submitClassName="btn btn-outline-danger btn-sm"
                    confirmMessage="Reject this registration?"
                    inline
                  >
                    <input name="reason" placeholder="Reason for rejecting" />
                  </ActionForm>
                </div>
              ),
              body: (
                <>
                  <div className="drw-chips">
                    <span>
                      <Icon name="globe" size={13} /> {COUNTRY_OPTIONS.find((c) => c.code === r.country)?.label ?? "No country"}
                    </span>
                    <span>
                      <Icon name="clock" size={13} /> {fmtRelativeTime(r.created_at)}
                    </span>
                    <span className={v && v.missing.length ? "bad" : "good"}>
                      <Icon name="agreement" size={13} /> {v ? `${v.docs.length} document${v.docs.length === 1 ? "" : "s"} uploaded` : "No documents"}
                    </span>
                  </div>
                  <DetailSection title="Business">
                    <DetailList
                      grid
                      items={[
                        { label: "Email", value: emails.get(r.id) ?? "—" },
                        { label: "Phone", value: r.mobile || "—" },
                        { label: "Industry", value: r.category || "No category" },
                        { label: "Contact person", value: r.full_name || "—" },
                        { label: "Country", value: COUNTRY_OPTIONS.find((c) => c.code === r.country)?.label ?? "—" },
                        {
                          label: "Website",
                          value: website ? (
                            <a href={website} target="_blank" rel="noreferrer" className="link">
                              {website}
                            </a>
                          ) : (
                            "—"
                          ),
                        },
                      ]}
                    />
                  </DetailSection>

                  {r.status_reason && (
                    <div className="alert-banner warning mb-12">
                      <Icon name="info" size={14} />
                      <span>Information requested: {r.status_reason}</span>
                    </div>
                  )}

                  <DetailSection title="Verification documents">
                    {v && v.missing.length > 0 && <div className="auth-error mb-12">Missing required: {v.missing.join(", ")}</div>}
                    {!v || v.docs.length === 0 ? (
                      <div className="text-sm text-muted">Nothing uploaded yet.</div>
                    ) : (
                      <div className="vd-review">
                        {v.docs.map((d) => (
                          <div className="vd-review-row" key={d.id}>
                            <div className="vd-review-main">
                              <b>{d.label}</b>
                              <small>{d.number ? `No. ${d.number}` : "No number"}</small>
                              {d.status === "rejected" && d.reviewNote && <small className="text-danger">{d.reviewNote}</small>}
                            </div>
                            <StatusBadge tone={d.status === "approved" ? "success" : d.status === "rejected" ? "danger" : "info"}>{d.status}</StatusBadge>
                            {d.url && (
                              <a className="btn btn-secondary btn-sm" href={d.url} target="_blank" rel="noreferrer noopener">
                                View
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

                  <DetailSection title="Other documents">
                    {docsFor.length === 0 ? (
                      <div className="text-sm text-muted">None uploaded.</div>
                    ) : (
                      <div className="text-sm">
                        {docsFor.map((d, i) => (
                          <span key={d.id}>
                            {i > 0 && " · "}
                            {d.url ? (
                              <a href={d.url} target="_blank" rel="noreferrer" className="link">
                                {d.name}
                              </a>
                            ) : (
                              d.name
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </DetailSection>

                </>
              ),
            };
          }}
        />
      </div>
    </div>
  );
}
