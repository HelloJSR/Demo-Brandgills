import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { DataTable } from "@/components/ui/DataTable";
import { Icon } from "@/components/icons/Icon";
import { ActionForm } from "@/components/admin/ActionForm";
import { KeyValueList, SectionCard, StatusBadge } from "@/components/admin/AdminUi";
import { ACCOUNT_STATUS_LABEL, ACCOUNT_STATUS_TONE, accountLabel, displayName, getProfilesMap, humanize, isUuid } from "@/lib/admin/data";
import { fmtDate, fmtDateTime, fmtAdmin, ADMIN_CURRENCY_CODE } from "@/lib/format";
import { COLLAB_STAGE_LABEL, type CollabStage, type CreatorProfile, type MembershipPlan, type Profile } from "@brandgills/shared";
import { adjustCredits, adjustWallet, assignMembership, changeAccountStatus, requestMoreInfo, setCreatorFlags } from "../actions";

interface LedgerRow {
  id: string;
  type: string;
  description: string;
  amount: number;
  direction: "credit" | "debit";
  created_at: string;
}

interface CollabRow {
  id: string;
  brand_id: string;
  creator_id: string;
  stage: CollabStage;
  amount: number | null;
  created_at: string;
}

interface AuditRow {
  id: string;
  admin_id: string;
  action: string;
  notes: string | null;
  created_at: string;
}

export default async function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const admin = createAdminClient();

  const { data: profile } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle<Profile>();
  if (!profile) notFound();

  const isCreator = profile.account_type === "creator";
  const isBusiness = profile.account_type === "brand" || profile.account_type === "agency";

  const [
    { data: authUser },
    { data: creatorProfile },
    { data: brandProfile },
    { data: socials },
    { data: documents },
    { data: walletTx },
    { data: creditTx },
    { data: collabs },
    { data: plans },
    { data: tickets },
    { data: audit },
    { count: campaignCount },
  ] = await Promise.all([
    admin.auth.admin.getUserById(id),
    isCreator ? supabase.from("creator_profiles").select("*").eq("profile_id", id).maybeSingle<CreatorProfile & { featured: boolean }>() : Promise.resolve({ data: null }),
    isBusiness ? supabase.from("brand_profiles").select("website, description, headquarters, tagline").eq("profile_id", id).maybeSingle() : Promise.resolve({ data: null }),
    isCreator ? supabase.from("social_accounts").select("platform, handle, followers, engagement, connected, last_synced_at").eq("creator_id", id) : Promise.resolve({ data: [] }),
    isBusiness ? supabase.from("brand_documents").select("id, name, file_path, uploaded_at").eq("brand_id", id).order("uploaded_at", { ascending: false }) : Promise.resolve({ data: [] }),
    supabase.from("wallet_transactions").select("id, type, description, amount, direction, created_at").eq("profile_id", id).order("created_at", { ascending: false }).limit(15),
    supabase.from("credit_transactions").select("id, type, description, amount, direction, created_at").eq("profile_id", id).order("created_at", { ascending: false }).limit(15),
    supabase.from("collaborations").select("id, brand_id, creator_id, stage, amount, created_at").or(`brand_id.eq.${id},creator_id.eq.${id}`).order("created_at", { ascending: false }).limit(10),
    supabase.from("membership_plans").select("*").eq("active", true).order("sort_order"),
    supabase.from("support_tickets").select("id, subject, status, created_at").eq("profile_id", id).order("created_at", { ascending: false }).limit(5),
    supabase.from("admin_audit_log").select("id, admin_id, action, notes, created_at").eq("target_user_id", id).order("created_at", { ascending: false }).limit(15),
    supabase.from("campaigns").select("id", { count: "exact", head: true }).eq("brand_id", id),
  ]);

  const email = authUser?.user?.email ?? null;
  const lastSignIn = authUser?.user?.last_sign_in_at ?? null;
  const collabRows = (collabs ?? []) as CollabRow[];
  const auditRows = (audit ?? []) as AuditRow[];
  const people = await getProfilesMap([
    ...collabRows.flatMap((c) => [c.brand_id, c.creator_id]),
    ...auditRows.map((a) => a.admin_id),
    profile.referred_by,
  ]);

  const docLinks = await Promise.all(
    ((documents ?? []) as { id: string; name: string; file_path: string; uploaded_at: string }[]).map(async (d) => {
      const { data } = await supabase.storage.from("brand-documents").createSignedUrl(d.file_path, 600);
      return { ...d, url: data?.signedUrl ?? null };
    }),
  );
  let licenseUrl: string | null = null;
  if (creatorProfile?.license_document_url) {
    const { data } = await supabase.storage.from("creator-licenses").createSignedUrl(creatorProfile.license_document_url, 600);
    licenseUrl = data?.signedUrl ?? null;
  }

  const planList = (plans ?? []) as MembershipPlan[];
  const eligiblePlans = planList.filter((p) => p.audience === "all" || (isCreator ? p.audience === "creator" : p.audience === "brand"));
  const status = profile.status;
  const isAdminAccount = profile.account_type === "admin";
  const totalFollowers = ((socials ?? []) as { followers: number }[]).reduce((s, a) => s + (a.followers ?? 0), 0);

  return (
    <div>
      <PageHeader
        title={displayName(profile)}
        actions={
          <Link href="/admin/users" className="btn btn-secondary btn-sm">
            <Icon name="chevronLeft" size={13} /> All users
          </Link>
        }
      />

      <div className="card mb-16 admin-user-hero">
        <div className="avatar sz-64">{displayName(profile).slice(0, 2).toUpperCase()}</div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="admin-user-hero-name">
            {displayName(profile)}
            <StatusBadge tone={ACCOUNT_STATUS_TONE[status]}>{ACCOUNT_STATUS_LABEL[status]}</StatusBadge>
            {creatorProfile?.verified && <StatusBadge tone="gold">Verified</StatusBadge>}
            {creatorProfile?.featured && <StatusBadge tone="info">Featured</StatusBadge>}
          </div>
          <div className="text-sm text-muted">
            {accountLabel(profile)}
            {profile.username ? ` · @${profile.username}` : ""}
            {email ? ` · ${email}` : ""}
          </div>
          {profile.status_reason && (
            <div className="alert-banner warning mt-8">
              <Icon name="info" size={15} />
              <span>
                <b>Note shown to user:</b> {profile.status_reason}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-4 mb-16">
        <MetricCard label="Wallet Balance" value={fmtAdmin(Number(profile.wallet_balance ?? 0))} icon="wallet" />
        <MetricCard label="Credits" value={profile.credits ?? 0} icon="ai" />
        <MetricCard
          label="Membership"
          value={profile.membership_plan || "None"}
          icon="loyalty"
          note={profile.membership_expires_at ? `Until ${fmtDate(profile.membership_expires_at)}` : "No active plan"}
        />
        <MetricCard
          label={isCreator ? "Total Followers" : "Campaigns"}
          value={isCreator ? totalFollowers.toLocaleString("en-IN") : campaignCount ?? 0}
          icon={isCreator ? "social" : "campaigns"}
          note={`${collabRows.length} recent collaborations`}
        />
      </div>

      <div className="admin-two-col">
        <div>
          <SectionCard title="Account Details">
            <KeyValueList
              items={[
                { label: "Account type", value: accountLabel(profile) },
                { label: "Full name", value: profile.full_name },
                { label: "Business name", value: profile.business_name },
                { label: "Email", value: email },
                { label: "Mobile", value: profile.mobile },
                { label: "Category", value: profile.category },
                { label: "Country", value: profile.country },
                { label: "Joined", value: fmtDateTime(profile.created_at) },
                { label: "Last sign-in", value: lastSignIn ? fmtDateTime(lastSignIn) : "Never" },
                {
                  label: "Referred by",
                  value: profile.referred_by ? (
                    <Link className="link" href={`/admin/users/${profile.referred_by}`}>
                      {displayName(people.get(profile.referred_by))}
                    </Link>
                  ) : null,
                },
                ...(profile.account_type === "sales"
                  ? [
                      { label: "Referral code", value: profile.referral_code },
                      { label: "Commission %", value: profile.sales_commission_pct != null ? `${profile.sales_commission_pct}%` : "Default" },
                    ]
                  : []),
              ]}
            />
          </SectionCard>

          {isCreator && creatorProfile && (
            <SectionCard title="Creator Profile">
              <KeyValueList
                items={[
                  { label: "Categories", value: creatorProfile.categories?.join(", ") || null },
                  { label: "Location", value: creatorProfile.location },
                  { label: "Languages", value: creatorProfile.languages?.join(", ") || null },
                  { label: "Availability", value: creatorProfile.availability },
                  { label: "Starting price", value: creatorProfile.price_from != null ? fmtAdmin(Number(creatorProfile.price_from)) : null },
                  { label: "Verification", value: humanize(creatorProfile.verification_status) },
                  { label: "License #", value: creatorProfile.license_number },
                  {
                    label: "License document",
                    value: licenseUrl ? (
                      <a className="link" href={licenseUrl} target="_blank" rel="noreferrer">
                        View document
                      </a>
                    ) : null,
                  },
                ]}
              />
              <div className="form-section">
                <ActionForm action={setCreatorFlags.bind(null, id)} submitLabel="Save visibility & badges">
                  <label className="checkbox-row mb-8">
                    <input type="checkbox" name="verified" defaultChecked={creatorProfile.verified} /> Verified badge
                  </label>
                  <label className="checkbox-row mb-8">
                    <input type="checkbox" name="featured" defaultChecked={creatorProfile.featured} /> Featured creator
                  </label>
                  <label className="checkbox-row mb-8">
                    <input type="checkbox" name="is_public" defaultChecked={creatorProfile.is_public} /> Profile visible in discovery
                  </label>
                </ActionForm>
              </div>
            </SectionCard>
          )}

          {isCreator && (
            <SectionCard title="Connected Social Accounts" flush>
              <DataTable
                rows={(socials ?? []) as { platform: string; handle: string | null; followers: number; engagement: number; connected: boolean; last_synced_at: string | null }[]}
                emptyTitle="No social accounts"
                emptyDesc="This creator hasn't added any social accounts yet."
                columns={[
                  { label: "Platform", render: (s) => s.platform },
                  { label: "Handle", render: (s) => s.handle || "—" },
                  { label: "Followers", render: (s) => (s.followers ?? 0).toLocaleString("en-IN") },
                  { label: "Engagement", render: (s) => `${s.engagement ?? 0}%` },
                  { label: "Status", render: (s) => <StatusBadge tone={s.connected ? "success" : "neutral"}>{s.connected ? "Connected" : "Manual"}</StatusBadge> },
                  { label: "Last sync", render: (s) => (s.last_synced_at ? fmtDate(s.last_synced_at) : "—") },
                ]}
              />
            </SectionCard>
          )}

          {isBusiness && (
            <SectionCard title="Business Profile & Documents">
              <KeyValueList
                items={[
                  { label: "Website", value: brandProfile?.website },
                  { label: "Headquarters", value: brandProfile?.headquarters },
                  { label: "Tagline", value: brandProfile?.tagline },
                  { label: "Description", value: brandProfile?.description },
                ]}
              />
              <div className="form-section">
                <div className="text-sm fw-600 mb-8">Verification documents</div>
                {docLinks.length === 0 ? (
                  <div className="text-sm text-muted">No documents uploaded.</div>
                ) : (
                  docLinks.map((d) => (
                    <div className="partner-row" key={d.id}>
                      <div>
                        <div className="pr-name">{d.name}</div>
                        <div className="text-xs text-muted">Uploaded {fmtDate(d.uploaded_at)}</div>
                      </div>
                      {d.url && (
                        <a className="btn btn-secondary btn-sm" href={d.url} target="_blank" rel="noreferrer">
                          <Icon name="eye" size={13} /> View
                        </a>
                      )}
                    </div>
                  ))
                )}
              </div>
            </SectionCard>
          )}

          <SectionCard title="Recent Collaborations" flush>
            <DataTable<CollabRow>
              rows={collabRows}
              emptyTitle="No collaborations"
              emptyDesc="This user hasn't been part of any collaboration yet."
              columns={[
                {
                  label: "With",
                  render: (c) => {
                    const otherId = c.brand_id === id ? c.creator_id : c.brand_id;
                    return (
                      <Link className="link" href={`/admin/collaborations/${c.id}`}>
                        {displayName(people.get(otherId))}
                      </Link>
                    );
                  },
                },
                { label: "Stage", render: (c) => COLLAB_STAGE_LABEL[c.stage] ?? c.stage },
                { label: "Amount", render: (c) => fmtAdmin(Number(c.amount ?? 0)) },
                { label: "Started", render: (c) => fmtDate(c.created_at) },
              ]}
            />
          </SectionCard>

          <SectionCard title="Wallet Ledger (latest 15)" flush>
            <LedgerTable rows={(walletTx ?? []) as LedgerRow[]} money />
          </SectionCard>
          <SectionCard title="Credit Ledger (latest 15)" flush>
            <LedgerTable rows={(creditTx ?? []) as LedgerRow[]} />
          </SectionCard>
        </div>

        <div>
          {!isAdminAccount && (
            <SectionCard title="Account Actions">
              <p className="text-xs text-muted mb-12">The user is notified in-app (and by e-mail when enabled) about every change.</p>
              {(status === "pending_approval" || status === "pending_verification" || status === "rejected") && (
                <div className="admin-action-block">
                  <ActionForm action={changeAccountStatus.bind(null, id, "approve")} submitLabel="Approve & activate" />
                </div>
              )}
              {status === "pending_approval" && (
                <div className="admin-action-block">
                  <ActionForm action={requestMoreInfo.bind(null, id)} submitLabel="Request more information" submitClassName="btn btn-secondary btn-sm">
                    <textarea name="note" rows={2} placeholder="What's missing? e.g. GST certificate, company website…" />
                  </ActionForm>
                </div>
              )}
              {(status === "pending_approval" || status === "pending_verification") && (
                <div className="admin-action-block">
                  <ActionForm action={changeAccountStatus.bind(null, id, "reject")} submitLabel="Reject registration" submitClassName="btn btn-outline-danger btn-sm" confirmMessage="Reject this registration?">
                    <input name="reason" placeholder="Reason (shown to the user)" />
                  </ActionForm>
                </div>
              )}
              {status === "active" && (
                <div className="admin-action-block">
                  <ActionForm action={changeAccountStatus.bind(null, id, "suspend")} submitLabel="Suspend account" submitClassName="btn btn-outline-danger btn-sm" confirmMessage="Suspend this account? The user will be signed out of every portal page.">
                    <input name="reason" placeholder="Reason (shown to the user)" />
                  </ActionForm>
                </div>
              )}
              {(status === "suspended" || status === "deactivated") && (
                <div className="admin-action-block">
                  <ActionForm action={changeAccountStatus.bind(null, id, "reactivate")} submitLabel="Reactivate account" />
                </div>
              )}
              {status !== "deactivated" && (
                <div className="admin-action-block">
                  <ActionForm action={changeAccountStatus.bind(null, id, "deactivate")} submitLabel="Deactivate account" submitClassName="btn btn-ghost btn-sm" confirmMessage="Deactivate this account?">
                    <input name="reason" placeholder="Reason (optional)" />
                  </ActionForm>
                </div>
              )}
            </SectionCard>
          )}

          <SectionCard title="Membership">
            <ActionForm action={assignMembership.bind(null, id)} submitLabel="Update membership">
              <div className="field">
                <label>Plan</label>
                <select name="plan_id" defaultValue="">
                  <option value="">No membership</option>
                  {eligiblePlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {fmtAdmin(Number(p.price_inr))} / {p.duration_days} days
                    </option>
                  ))}
                </select>
                {eligiblePlans.length === 0 && (
                  <div className="hint">
                    No active plans for this role yet — <Link className="link" href="/admin/memberships">create one</Link>.
                  </div>
                )}
              </div>
              <label className="checkbox-row mb-12">
                <input type="checkbox" name="grant_credits" defaultChecked /> Also grant the plan&apos;s included credits
              </label>
            </ActionForm>
          </SectionCard>

          <SectionCard title="Wallet Adjustment / Refund">
            <ActionForm action={adjustWallet.bind(null, id)} submitLabel="Apply to wallet" confirmMessage="Apply this wallet adjustment?">
              <div className="field-grid admin-compact-grid">
                <div className="field">
                  <label>Type</label>
                  <select name="kind" defaultValue="adjustment">
                    <option value="adjustment">Adjustment</option>
                    <option value="refund">Refund (credit)</option>
                  </select>
                </div>
                <div className="field">
                  <label>Direction</label>
                  <select name="direction" defaultValue="credit">
                    <option value="credit">Credit (+)</option>
                    <option value="debit">Debit (−)</option>
                  </select>
                </div>
              </div>
              <div className="field">
                <label>Amount ({ADMIN_CURRENCY_CODE})</label>
                <input name="amount" type="number" min="1" step="0.01" required />
              </div>
              <div className="field">
                <label>Reason</label>
                <input name="reason" placeholder="Shown on the user's ledger" required />
              </div>
            </ActionForm>
          </SectionCard>

          <SectionCard title="Credits Adjustment">
            <ActionForm action={adjustCredits.bind(null, id)} submitLabel="Apply to credits">
              <div className="field-grid admin-compact-grid">
                <div className="field">
                  <label>Action</label>
                  <select name="direction" defaultValue="credit">
                    <option value="credit">Add credits</option>
                    <option value="debit">Remove credits</option>
                  </select>
                </div>
                <div className="field">
                  <label>Credits</label>
                  <input name="amount" type="number" min="1" step="1" required />
                </div>
              </div>
              <div className="field">
                <label>Reason</label>
                <input name="reason" placeholder="e.g. Goodwill credit for a failed unlock" required />
              </div>
            </ActionForm>
          </SectionCard>

          <SectionCard title="Support Tickets">
            {(tickets ?? []).length === 0 ? (
              <div className="text-sm text-muted">No tickets from this user.</div>
            ) : (
              ((tickets ?? []) as { id: string; subject: string; status: string; created_at: string }[]).map((t) => (
                <Link key={t.id} href={`/admin/support/${t.id}`} className="partner-row admin-link-row">
                  <div>
                    <div className="pr-name">{t.subject}</div>
                    <div className="text-xs text-muted">{fmtDate(t.created_at)}</div>
                  </div>
                  <StatusBadge tone={t.status === "resolved" || t.status === "closed" ? "success" : "warning"}>{humanize(t.status)}</StatusBadge>
                </Link>
              ))
            )}
          </SectionCard>

          <SectionCard title="Admin History">
            {auditRows.length === 0 ? (
              <div className="text-sm text-muted">No admin actions on this account yet.</div>
            ) : (
              <div className="timeline">
                {auditRows.map((a) => (
                  <div className="t-item" key={a.id}>
                    <div className="text-sm fw-600">{humanize(a.action.replace(".", " "))}</div>
                    {a.notes && <div className="text-xs">{a.notes}</div>}
                    <div className="t-meta text-xs text-muted">
                      {displayName(people.get(a.admin_id))} · {fmtDateTime(a.created_at)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}

function LedgerTable({ rows, money }: { rows: LedgerRow[]; money?: boolean }) {
  return (
    <DataTable<LedgerRow>
      rows={rows}
      emptyTitle="No transactions"
      emptyDesc="Nothing recorded yet."
      columns={[
        { label: "Date", render: (r) => fmtDate(r.created_at) },
        { label: "Type", render: (r) => humanize(r.type) },
        { label: "Description", render: (r) => r.description },
        {
          label: "Amount",
          render: (r) => (
            <span className={r.direction === "credit" ? "admin-amount-in" : "admin-amount-out"}>
              {r.direction === "credit" ? "+" : "−"}
              {money ? fmtAdmin(Number(r.amount)) : r.amount}
            </span>
          ),
        },
      ]}
    />
  );
}
