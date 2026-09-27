import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { ActionForm } from "@/components/admin/ActionForm";
import { missingRequired, requirementsFor, uploadedDocs } from "@/lib/verification";
import { setVerificationDocStatus } from "../verifications/actions";
import { StatusBadge } from "@/components/admin/AdminUi";
import { accountLabel, displayName, getEmailsMap } from "@/lib/admin/data";
import { fmtDateTime, fmtRelativeTime } from "@/lib/format";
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
  status_reason: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

// Business verification queue (proposal §4.1 / §4.4): brand and agency
// accounts land in pending_approval after e-mail OTP and stay locked out
// until an admin reviews them here.
export default async function AdminApprovalsPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, account_type, full_name, business_name, username, mobile, category, status_reason, metadata, created_at, country")
    .eq("status", "pending_approval")
    .order("created_at", { ascending: true })
    .limit(50);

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
      <PageHeader title="Account Approvals" />
      {rows.length === 0 ? (
        <EmptyState icon="checkCircle" title="Nothing waiting for approval" desc="New brand and agency registrations will appear here after they verify their e-mail." />
      ) : (
        <div className="admin-approval-list">
          {rows.map((r) => {
            const docsFor = docsByBrand.get(r.id) ?? [];
            const website = websiteById.get(r.id);
            return (
              <div className="card admin-approval-card" key={r.id}>
                <div className="admin-approval-head">
                  <div>
                    <Link href={`/admin/users/${r.id}`} className="pr-name link">
                      {displayName(r)}
                    </Link>
                    <div className="text-xs text-muted mt-8">
                      {accountLabel(r)} · Registered {fmtRelativeTime(r.created_at)} ({fmtDateTime(r.created_at)})
                    </div>
                  </div>
                  <StatusBadge tone="warning">Pending approval</StatusBadge>
                </div>

                <div className="admin-approval-facts">
                  <span>
                    <Icon name="mail" size={13} /> {emails.get(r.id) ?? "—"}
                  </span>
                  <span>
                    <Icon name="phone" size={13} /> {r.mobile || "—"}
                  </span>
                  <span>
                    <Icon name="building" size={13} /> {r.category || "No category"}
                  </span>
                  {r.full_name && (
                    <span>
                      <Icon name="creators" size={13} /> Contact: {r.full_name}
                    </span>
                  )}
                  {website && (
                    <a href={website} target="_blank" rel="noreferrer" className="link">
                      <Icon name="globe" size={13} /> {website}
                    </a>
                  )}
                </div>

                {(() => {
                  const v = verification.get(r.id);
                  if (!v) return null;
                  return (
                    <div className="mt-8">
                      <div className="text-xs mb-8">
                        <b>Verification documents:</b> {v.docs.length} uploaded
                        {v.missing.length ? <span className="text-danger"> · missing required: {v.missing.join(", ")}</span> : v.docs.length ? " · all required present" : ""}
                      </div>
                      {v.docs.length > 0 && (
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
                    </div>
                  );
                })()}

                <div className="text-xs mt-8">
                  <b>Other documents:</b>{" "}
                  {docsFor.length === 0
                    ? "none uploaded"
                    : docsFor.map((d, i) => (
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

                {r.status_reason && (
                  <div className="alert-banner warning mt-8">
                    <Icon name="info" size={14} />
                    <span>Information requested: {r.status_reason}</span>
                  </div>
                )}

                <div className="admin-approval-actions">
                  <ActionForm action={changeAccountStatus.bind(null, r.id, "approve")} submitLabel="Approve" inline />
                  <ActionForm action={requestMoreInfo.bind(null, r.id)} submitLabel="Request info" submitClassName="btn btn-secondary btn-sm" inline>
                    <input name="note" placeholder="What's missing?" />
                  </ActionForm>
                  <ActionForm
                    action={changeAccountStatus.bind(null, r.id, "reject")}
                    submitLabel="Reject"
                    submitClassName="btn btn-outline-danger btn-sm"
                    confirmMessage="Reject this registration?"
                    inline
                  >
                    <input name="reason" placeholder="Reason" />
                  </ActionForm>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
