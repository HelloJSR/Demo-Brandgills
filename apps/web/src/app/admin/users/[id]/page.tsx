import Link from "next/link";
import { plainText } from "@/lib/markdown-lite";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { DataTable } from "@/components/ui/DataTable";
import { Icon, type IconName } from "@/components/icons/Icon";
import { ActionForm } from "@/components/admin/ActionForm";
import { DetailsTable, SectionCard, StatusBadge } from "@/components/admin/AdminUi";
import { ACCOUNT_STATUS_LABEL, ACCOUNT_STATUS_TONE, accountLabel, displayName, getProfilesMap, humanize, isUuid } from "@/lib/admin/data";
import { CAMPAIGN_STATUS_TONE, COLLAB_STAGE_TONE } from "@/lib/admin/status";
import { uploadedDocs, type UploadedDoc } from "@/lib/verification";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { COLLAB_STAGE_LABEL, type CollabStage, type CreatorProfile, type Profile } from "@brandgills/shared";
import { changeAccountStatus } from "../actions";
import { PasswordResetTools } from "@/components/admin/PasswordResetTools";
import { getAdminMoney } from "@/lib/admin/money";

type TabKey = "overview" | "profile" | "social" | "documents" | "campaigns" | "collaborations" | "wallet" | "credits" | "support" | "activity" | "manage";

interface LedgerRow {
  id: string;
  type: string;
  description: string;
  amount: number;
  direction: "credit" | "debit";
  created_at: string;
  platform_fee?: number | null;
}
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
interface CampaignRow {
  id: string;
  title: string;
  status: string;
  campaign_type: string;
  budget: number | null;
  creator_slots: number;
  application_deadline: string | null;
  created_at: string;
}
interface SocialRow {
  platform: string;
  handle: string | null;
  followers: number;
  engagement: number;
  connected: boolean;
  last_synced_at: string | null;
}
interface TicketRow {
  id: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  created_at: string;
  updated_at: string;
}
interface AuditRow {
  id: string;
  admin_id: string;
  action: string;
  notes: string | null;
  created_at: string;
}

const DOC_TONE: Record<UploadedDoc["status"], string> = { submitted: "info", approved: "success", rejected: "danger" };
const PRIORITY_TONE: Record<string, string> = { low: "neutral", normal: "info", high: "warning", urgent: "danger" };

export default async function AdminUserDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { fmtAdmin } = await getAdminMoney();
  const { id } = await params;
  const { tab: tabParam } = await searchParams;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const admin = createAdminClient();

  const { data: profile } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle<Profile>();
  if (!profile) notFound();

  const isCreator = profile.account_type === "creator";
  const isBusiness = profile.account_type === "brand" || profile.account_type === "agency";

  // What every tab needs: the account itself, who they are, and the counts for the tab badges.
  const [{ data: authUser }, { data: creatorProfile }, { data: brandProfile }, { data: socials }, { count: campaignCount }, { count: collabCount }, { count: ticketCount }] = await Promise.all([
    admin.auth.admin.getUserById(id),
    isCreator ? supabase.from("creator_profiles").select("*").eq("profile_id", id).maybeSingle<CreatorProfile & { featured: boolean }>() : Promise.resolve({ data: null }),
    isBusiness ? supabase.from("brand_profiles").select("*").eq("profile_id", id).maybeSingle<{ website: string | null; description: string | null; headquarters: string | null; tagline: string | null; featured?: boolean; featured_rank?: number | null }>() : Promise.resolve({ data: null }),
    isCreator ? supabase.from("social_accounts").select("platform, handle, followers, engagement, connected, last_synced_at").eq("creator_id", id).order("followers", { ascending: false }) : Promise.resolve({ data: [] }),
    isBusiness ? supabase.from("campaigns").select("id", { count: "exact", head: true }).eq("brand_id", id) : Promise.resolve({ count: 0 }),
    supabase.from("collaborations").select("id", { count: "exact", head: true }).or(`brand_id.eq.${id},creator_id.eq.${id}`),
    supabase.from("support_tickets").select("id", { count: "exact", head: true }).eq("profile_id", id),
  ]);

  const email = authUser?.user?.email ?? null;
  const lastSignIn = authUser?.user?.last_sign_in_at ?? null;
  const socialRows = (socials ?? []) as SocialRow[];
  const totalFollowers = socialRows.reduce((s, a) => s + (a.followers ?? 0), 0);
  const status = profile.status;
  const isAdminAccount = profile.account_type === "admin";
  const countryLabel = COUNTRY_OPTIONS.find((c) => c.code === profile.country)?.label ?? profile.country;
  const base = `/admin/users/${id}`;
  // Extra details from the sign-up form after "Continue with Google" (profiles.metadata.signup).
  const signupRaw = (profile.metadata as Record<string, unknown> | null)?.signup;
  const signup = (signupRaw && typeof signupRaw === "object" ? signupRaw : {}) as Record<string, string | undefined>;
  const signInMethods = [...new Set((authUser?.user?.identities ?? []).map((i) => (i.provider === "email" ? "Email" : i.provider === "google" ? "Google" : humanize(i.provider))))];
  const websiteHref = (w: string) => (/^https?:\/\//i.test(w) ? w : w.startsWith("@") ? `https://instagram.com/${w.slice(1)}` : `https://${w}`);
  const signupWebsite = signup.website ? (
    <a className="link" href={websiteHref(signup.website)} target="_blank" rel="noreferrer">
      {signup.website}
    </a>
  ) : null;

  // ---- tabs: only the ones that apply to this kind of account ----
  const tabs: { key: TabKey; label: string; icon: IconName; count?: number }[] = [
    { key: "overview", label: "Overview", icon: "dashboard" },
    ...(isCreator || isBusiness ? [{ key: "profile" as TabKey, label: isCreator ? "Creator profile" : "Business profile", icon: (isCreator ? "creators" : "building") as IconName }] : []),
    ...(isCreator ? [{ key: "social" as TabKey, label: "Social accounts", icon: "social" as IconName, count: socialRows.length }] : []),
    ...(isCreator || isBusiness ? [{ key: "documents" as TabKey, label: "Documents", icon: "agreement" as IconName }] : []),
    ...(isBusiness ? [{ key: "campaigns" as TabKey, label: "Campaigns", icon: "campaigns" as IconName, count: campaignCount ?? 0 }] : []),
    { key: "collaborations", label: "Collaborations", icon: "collab", count: collabCount ?? 0 },
    { key: "wallet", label: "Wallet", icon: "wallet" },
    { key: "credits", label: "Credits", icon: "ai" },
    { key: "support", label: "Support", icon: "chat", count: ticketCount ?? 0 },
    { key: "activity", label: "Admin history", icon: "clock" },
    { key: "manage", label: "Manage", icon: "settings" },
  ];
  const tab: TabKey = tabs.some((t) => t.key === tabParam) ? (tabParam as TabKey) : "overview";
  const tabHref = (t: TabKey) => (t === "overview" ? base : `${base}?tab=${t}`);

  // ---- the data of the open tab only ----
  let body: React.ReactNode = null;

  if (tab === "overview") {
    const people = await getProfilesMap([profile.referred_by]);
    body = (
      <SectionCard title="Account details" flush>
        <DetailsTable
          groups={[
            {
              title: "Account",
              icon: "creators",
              rows: [
                { label: "Account type", value: accountLabel(profile) },
                { label: "Status", value: <StatusBadge tone={ACCOUNT_STATUS_TONE[status]}>{ACCOUNT_STATUS_LABEL[status]}</StatusBadge> },
                { label: "Full name", value: profile.full_name },
                { label: "Business name", value: profile.business_name },
                { label: "Username", value: profile.username ? `@${profile.username}` : null },
                { label: "Category", value: profile.category },
              ],
            },
            {
              title: "Contact & location",
              icon: "mail",
              rows: [
                { label: "Email", value: email },
                { label: "Mobile", value: profile.mobile },
                { label: "Country", value: countryLabel },
                { label: "WhatsApp", value: signup.whatsapp },
                { label: "City", value: signup.city },
                { label: "State / region", value: signup.state },
              ],
            },
            ...(signup.method
              ? [
                  {
                    title: "Sign-up details",
                    icon: "agreement" as IconName,
                    rows: [
                      { label: "Signed up with", value: signup.method === "google" ? "Google" : humanize(signup.method) },
                      { label: "Heard about BrandGills", value: signup.heard_from },
                      ...(isBusiness
                        ? [
                            { label: "Website / Instagram", value: signupWebsite },
                            ...(profile.country === "IN" ? [{ label: "GST number", value: signup.gst_number }] : []),
                          ]
                        : []),
                      ...(signup.brands_managed ? [{ label: "Brands managed", value: signup.brands_managed }] : []),
                    ],
                  },
                ]
              : []),
            {
              title: "Plan & balances",
              icon: "wallet",
              rows: [
                { label: "Membership", value: profile.membership_plan ? `${profile.membership_plan}${profile.membership_expires_at ? ` · until ${fmtDate(profile.membership_expires_at)}` : ""}` : "No active plan" },
                { label: "Wallet balance", value: fmtAdmin(Number(profile.wallet_balance ?? 0)) },
                { label: "Credits", value: `${profile.credits ?? 0}` },
              ],
            },
            {
              title: "Activity",
              icon: "clock",
              rows: [
                { label: "Joined", value: fmtDateTime(profile.created_at) },
                { label: "Last sign-in", value: lastSignIn ? fmtDateTime(lastSignIn) : "Never" },
                { label: "Signs in with", value: signInMethods.join(", ") || null },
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
                      { label: "Commission %", value: profile.sales_commission_pct != null ? `${profile.sales_commission_pct}%` : "Default rate" },
                    ]
                  : []),
              ],
            },
          ]}
        />
      </SectionCard>
    );
  }

  if (tab === "profile" && isCreator) {
    let licenseUrl: string | null = null;
    if (creatorProfile?.license_document_url) {
      const { data } = await supabase.storage.from("creator-licenses").createSignedUrl(creatorProfile.license_document_url, 600);
      licenseUrl = data?.signedUrl ?? null;
    }
    body = (
      <SectionCard title="Creator profile" flush>
        {!creatorProfile ? (
          <div className="text-sm text-muted" style={{ padding: 20 }}>
            This creator hasn&apos;t set up a profile yet.
          </div>
        ) : (
          <DetailsTable
            groups={[
              {
                title: "About",
                icon: "creators",
                rows: [
                  { label: "Niches", value: creatorProfile.categories?.length ? <span className="dtl-tags">{creatorProfile.categories.map((c) => <span key={c}>{c}</span>)}</span> : null },
                  { label: "Location", value: creatorProfile.location },
                  { label: "Languages", value: creatorProfile.languages?.join(", ") || null },
                  { label: "Availability", value: creatorProfile.availability },
                  { label: "Starting price", value: creatorProfile.price_from != null ? fmtAdmin(Number(creatorProfile.price_from)) : null },
                  { label: "Public profile", value: <StatusBadge tone={creatorProfile.is_public ? "success" : "neutral"}>{creatorProfile.is_public ? "Public" : "Hidden"}</StatusBadge> },
                  { label: "Bio", value: creatorProfile.bio ? plainText(creatorProfile.bio) : null },
                ],
              },
              {
                title: "Verification",
                icon: "shield",
                rows: [
                  { label: "Status", value: <StatusBadge tone={creatorProfile.verification_status === "verified" ? "success" : creatorProfile.verification_status === "rejected" ? "danger" : creatorProfile.verification_status === "pending" ? "warning" : "neutral"}>{humanize(creatorProfile.verification_status)}</StatusBadge> },
                  { label: "Verified badge", value: creatorProfile.verified ? "Yes" : "No" },
                  { label: "Featured", value: creatorProfile.featured ? "Yes" : "No" },
                  { label: "License number", value: creatorProfile.license_number },
                  {
                    label: "License document",
                    value: licenseUrl ? (
                      <a className="link" href={licenseUrl} target="_blank" rel="noreferrer">
                        View document
                      </a>
                    ) : null,
                  },
                  {
                    label: "Certifications",
                    value: creatorProfile.certifications?.length ? (
                      <div className="dtl-stack">
                        {creatorProfile.certifications.map((c, i) => (
                          <span key={i}>{[c.title, c.issuer, c.year].filter(Boolean).join(" · ")}</span>
                        ))}
                      </div>
                    ) : null,
                  },
                ],
              },
            ]}
          />
        )}
      </SectionCard>
    );
  }

  if (tab === "profile" && isBusiness) {
    body = (
      <SectionCard title="Business profile" flush>
        <DetailsTable
          groups={[
            {
              title: "Company",
              icon: "building",
              rows: [
                { label: "Business name", value: profile.business_name },
                { label: "Industry", value: profile.category },
                { label: "Tagline", value: brandProfile?.tagline },
                { label: "Headquarters", value: brandProfile?.headquarters },
                {
                  label: "Website",
                  value: brandProfile?.website ? (
                    <a className="link" href={brandProfile.website} target="_blank" rel="noreferrer">
                      {brandProfile.website}
                    </a>
                  ) : (
                    signupWebsite
                  ),
                },
                ...(signup.gst_number ? [{ label: "GST number", value: signup.gst_number }] : []),
                { label: "Description", value: brandProfile?.description ? plainText(brandProfile.description) : null },
              ],
            },
          ]}
        />
      </SectionCard>
    );
  }

  if (tab === "social" && isCreator) {
    body = (
      <SectionCard title="Social accounts" flush actions={<span className="text-xs text-muted">{totalFollowers.toLocaleString("en-IN")} followers in total</span>}>
        <DataTable<SocialRow>
          rows={socialRows}
          emptyTitle="No social accounts"
          emptyDesc="This creator hasn't added any social accounts yet."
          columns={[
            { label: "Platform", render: (s) => <b>{s.platform}</b> },
            { label: "Handle", render: (s) => s.handle || "—" },
            { label: "Followers", render: (s) => (s.followers ?? 0).toLocaleString("en-IN"), align: "right" as const, nowrap: true },
            { label: "Engagement", render: (s) => `${s.engagement ?? 0}%` },
            { label: "Connection", render: (s) => <StatusBadge tone={s.connected ? "success" : "neutral"}>{s.connected ? "Connected via API" : "Entered manually"}</StatusBadge> },
            { label: "Last sync", render: (s) => (s.last_synced_at ? fmtDateTime(s.last_synced_at) : "—") },
          ]}
        />
      </SectionCard>
    );
  }

  if (tab === "documents" && (isCreator || isBusiness)) {
    const docs = await uploadedDocs(id, isCreator ? "creator" : "brand");
    const { data: otherDocs } = isBusiness ? await supabase.from("brand_documents").select("id, name, file_path, uploaded_at").eq("brand_id", id).order("uploaded_at", { ascending: false }) : { data: [] };
    const other = await Promise.all(
      ((otherDocs ?? []) as { id: string; name: string; file_path: string; uploaded_at: string }[]).map(async (d) => {
        const { data } = await supabase.storage.from("brand-documents").createSignedUrl(d.file_path, 600);
        return { ...d, url: data?.signedUrl ?? null };
      }),
    );
    body = (
      <>
        <SectionCard title="Verification documents" flush>
          <DataTable<UploadedDoc>
            rows={docs}
            emptyTitle="No documents uploaded"
            emptyDesc="They haven't uploaded any verification documents yet."
            columns={[
              { label: "Document", render: (d) => <b>{d.label}</b> },
              { label: "Number", render: (d) => d.number || "—" },
              { label: "Status", render: (d) => <StatusBadge tone={DOC_TONE[d.status]}>{humanize(d.status)}</StatusBadge> },
              { label: "Uploaded", render: (d) => fmtDate(d.uploadedAt) },
              { label: "Review note", render: (d) => (d.reviewNote ? <span className="text-danger">{d.reviewNote}</span> : "—") },
              {
                label: "",
                render: (d) =>
                  d.url ? (
                    <a className="btn btn-secondary btn-sm" href={d.url} target="_blank" rel="noreferrer noopener">
                      <Icon name="eye" size={13} /> View
                    </a>
                  ) : null,
              },
            ]}
          />
        </SectionCard>
        {isBusiness && (
          <SectionCard title="Other documents" flush>
            <DataTable
              rows={other}
              emptyTitle="No other documents"
              emptyDesc="Nothing else was uploaded."
              columns={[
                { label: "Name", render: (d) => <b>{d.name}</b> },
                { label: "Uploaded", render: (d) => fmtDate(d.uploaded_at) },
                {
                  label: "",
                  render: (d) =>
                    d.url ? (
                      <a className="btn btn-secondary btn-sm" href={d.url} target="_blank" rel="noreferrer">
                        <Icon name="eye" size={13} /> View
                      </a>
                    ) : null,
                },
              ]}
            />
          </SectionCard>
        )}
      </>
    );
  }

  if (tab === "campaigns" && isBusiness) {
    const { data } = await supabase.from("campaigns").select("id, title, status, campaign_type, budget, creator_slots, application_deadline, created_at").eq("brand_id", id).order("created_at", { ascending: false }).limit(50);
    const rows = (data ?? []) as CampaignRow[];
    const { data: apps } = rows.length ? await supabase.from("campaign_applications").select("campaign_id").in("campaign_id", rows.map((r) => r.id)) : { data: [] };
    const applicants = new Map<string, number>();
    for (const a of (apps ?? []) as { campaign_id: string }[]) applicants.set(a.campaign_id, (applicants.get(a.campaign_id) ?? 0) + 1);
    body = (
      <SectionCard title="Campaigns" flush actions={<span className="text-xs text-muted">{campaignCount ?? 0} in total</span>}>
        <DataTable<CampaignRow>
          rows={rows}
          emptyTitle="No campaigns"
          emptyDesc="This brand hasn't posted a campaign yet."
          columns={[
            {
              label: "Campaign",
              render: (c) => (
                <Link className="link" href={`/admin/campaigns/${c.id}`}>
                  <b>{c.title}</b>
                </Link>
              ),
            },
            { label: "Type", render: (c) => humanize(c.campaign_type) },
            { label: "Status", render: (c) => <StatusBadge tone={CAMPAIGN_STATUS_TONE[c.status] ?? "neutral"}>{humanize(c.status)}</StatusBadge> },
            { label: "Budget", render: (c) => fmtAdmin(Number(c.budget ?? 0)), align: "right" as const, nowrap: true },
            { label: "Applicants", render: (c) => `${applicants.get(c.id) ?? 0} / ${c.creator_slots} slots` },
            { label: "Deadline", render: (c) => (c.application_deadline ? fmtDate(c.application_deadline) : "—"), nowrap: true },
            { label: "Created", render: (c) => fmtDate(c.created_at), nowrap: true },
          ]}
        />
      </SectionCard>
    );
  }

  if (tab === "collaborations") {
    const { data } = await supabase
      .from("collaborations")
      .select("id, brand_id, creator_id, campaign_id, stage, amount, platform, deadline, created_at, updated_at")
      .or(`brand_id.eq.${id},creator_id.eq.${id}`)
      .order("updated_at", { ascending: false })
      .limit(50);
    const rows = (data ?? []) as CollabRow[];
    const people = await getProfilesMap(rows.flatMap((c) => [c.brand_id, c.creator_id]));
    const campaignIds = Array.from(new Set(rows.map((r) => r.campaign_id).filter((x): x is string => !!x)));
    const { data: titles } = campaignIds.length ? await supabase.from("campaigns").select("id, title").in("id", campaignIds) : { data: [] };
    const titleOf = new Map(((titles ?? []) as { id: string; title: string }[]).map((t) => [t.id, t.title]));
    body = (
      <SectionCard title="Collaborations" flush actions={<span className="text-xs text-muted">Latest 50 of {collabCount ?? 0}</span>}>
        <DataTable<CollabRow>
          rows={rows}
          emptyTitle="No collaborations"
          emptyDesc="This user hasn't been part of any collaboration yet."
          columns={[
            {
              label: "With",
              render: (c) => {
                const otherId = c.brand_id === id ? c.creator_id : c.brand_id;
                return (
                  <div className="admin-user-cell">
                    <Link className="cell-primary link" href={`/admin/users/${otherId}`}>
                      {displayName(people.get(otherId))}
                    </Link>
                    <span className="text-xs text-muted">{c.brand_id === id ? "Creator" : "Brand"}</span>
                  </div>
                );
              },
            },
            { label: "Campaign", render: (c) => (c.campaign_id ? titleOf.get(c.campaign_id) ?? "—" : "Direct invite") },
            { label: "Stage", render: (c) => <StatusBadge tone={COLLAB_STAGE_TONE[c.stage] ?? "neutral"}>{COLLAB_STAGE_LABEL[c.stage] ?? c.stage}</StatusBadge> },
            { label: "Platform", render: (c) => c.platform || "—" },
            { label: "Amount", render: (c) => fmtAdmin(Number(c.amount ?? 0)), align: "right" as const, nowrap: true },
            { label: "Deadline", render: (c) => (c.deadline ? fmtDate(c.deadline) : "—"), nowrap: true },
            { label: "Started", render: (c) => fmtDate(c.created_at) },
            {
              label: "",
              render: (c) => (
                <Link className="btn btn-secondary btn-sm" href={`/admin/collaborations/${c.id}`}>
                  Open
                </Link>
              ),
            },
          ]}
        />
      </SectionCard>
    );
  }

  if (tab === "wallet" || tab === "credits") {
    const isWallet = tab === "wallet";
    const { data } = await supabase
      .from(isWallet ? "wallet_transactions" : "credit_transactions")
      .select(isWallet ? "id, type, description, amount, direction, created_at, platform_fee" : "id, type, description, amount, direction, created_at")
      .eq("profile_id", id)
      .order("created_at", { ascending: false })
      .limit(100);
    const rows = (data ?? []) as unknown as LedgerRow[];
    const money = (n: number) => (isWallet ? fmtAdmin(n) : n.toLocaleString("en-IN"));
    const totalIn = rows.filter((r) => r.direction === "credit").reduce((s, r) => s + Number(r.amount), 0);
    const totalOut = rows.filter((r) => r.direction === "debit").reduce((s, r) => s + Number(r.amount), 0);
    body = (
      <>
        <div className="grid grid-3 mb-16">
          <MetricCard label={isWallet ? "Wallet balance" : "Credit balance"} value={isWallet ? fmtAdmin(Number(profile.wallet_balance ?? 0)) : profile.credits ?? 0} icon={isWallet ? "wallet" : "ai"} />
          <MetricCard label="In (latest 100)" value={money(totalIn)} icon="trendUp" />
          <MetricCard label="Out (latest 100)" value={money(totalOut)} icon="trendDown" />
        </div>
        <SectionCard
          title={isWallet ? "Wallet ledger" : "Credit ledger"}
          flush
          actions={
            isWallet ? (
              <Link href={`/admin/transactions?user=${id}`} className="link text-xs">
                Open in Transactions
              </Link>
            ) : (
              <Link href={`/admin/transactions?user=${id}&ledger=credits`} className="link text-xs">
                Open in Transactions
              </Link>
            )
          }
        >
          <DataTable<LedgerRow>
            rows={rows}
            emptyTitle="No transactions"
            emptyDesc="Nothing recorded yet."
            columns={[
              { label: "Date", render: (r) => fmtDateTime(r.created_at), nowrap: true },
              { label: "Type", render: (r) => <StatusBadge tone={r.direction === "credit" ? "success" : "neutral"}>{humanize(r.type)}</StatusBadge> },
              { label: "Description", render: (r) => r.description },
              {
                label: "Amount",
                render: (r) => (
                  <span className={r.direction === "credit" ? "admin-amount-in" : "admin-amount-out"}>
                    {r.direction === "credit" ? "+" : "−"}
                    {money(Number(r.amount))}
                  </span>
                ),
              },
              ...(isWallet ? [{ label: "Fee", render: (r: LedgerRow) => (r.platform_fee != null && Number(r.platform_fee) > 0 ? fmtAdmin(Number(r.platform_fee)) : "—") }] : []),
            ]}
          />
        </SectionCard>
      </>
    );
  }

  if (tab === "support") {
    const { data } = await supabase.from("support_tickets").select("id, subject, category, priority, status, created_at, updated_at").eq("profile_id", id).order("created_at", { ascending: false }).limit(50);
    body = (
      <SectionCard title="Support tickets" flush>
        <DataTable<TicketRow>
          rows={(data ?? []) as TicketRow[]}
          emptyTitle="No tickets"
          emptyDesc="This user hasn't raised a support ticket."
          columns={[
            {
              label: "Subject",
              render: (t) => (
                <Link className="link" href={`/admin/support/${t.id}`}>
                  <b>{t.subject}</b>
                </Link>
              ),
            },
            { label: "Category", render: (t) => humanize(t.category) },
            { label: "Priority", render: (t) => <StatusBadge tone={PRIORITY_TONE[t.priority] ?? "neutral"}>{humanize(t.priority)}</StatusBadge> },
            { label: "Status", render: (t) => <StatusBadge tone={t.status === "resolved" || t.status === "closed" ? "success" : "warning"}>{humanize(t.status)}</StatusBadge> },
            { label: "Raised", render: (t) => fmtDate(t.created_at) },
            { label: "Updated", render: (t) => fmtDate(t.updated_at), nowrap: true },
          ]}
        />
      </SectionCard>
    );
  }

  if (tab === "activity") {
    const { data } = await supabase.from("admin_audit_log").select("id, admin_id, action, notes, created_at").eq("target_user_id", id).order("created_at", { ascending: false }).limit(100);
    const rows = (data ?? []) as AuditRow[];
    const people = await getProfilesMap(rows.map((a) => a.admin_id));
    body = (
      <SectionCard title="Admin history" flush>
        <DataTable<AuditRow>
          rows={rows}
          emptyTitle="No admin actions"
          emptyDesc="Nobody has acted on this account yet."
          columns={[
            { label: "Date", render: (a) => fmtDateTime(a.created_at), nowrap: true },
            { label: "Action", render: (a) => <b>{humanize(a.action.replace(".", " "))}</b> },
            { label: "Note", render: (a) => a.notes || "—" },
            { label: "By", render: (a) => displayName(people.get(a.admin_id)) },
          ]}
        />
      </SectionCard>
    );
  }

  if (tab === "manage") {
    const manageLinks: { href: string; label: string; desc: string; icon: IconName; danger?: boolean }[] = [
      ...(isCreator && creatorProfile ? [{ href: `${base}/visibility`, label: "Visibility & badges", desc: "Verified, featured, shown in discovery", icon: "star" as IconName }] : []),
      ...(isBusiness ? [{ href: `${base}/visibility`, label: "Featured brand", desc: brandProfile?.featured ? `Featured${brandProfile.featured_rank ? ` · position ${brandProfile.featured_rank}` : ""}` : "Show their campaigns first to creators", icon: "star" as IconName }] : []),
      { href: `${base}/membership`, label: "Membership", desc: profile.membership_plan ? `Current: ${profile.membership_plan}` : "Assign a plan", icon: "loyalty" },
      { href: `${base}/wallet`, label: "Wallet adjustment / refund", desc: `Balance ${fmtAdmin(Number(profile.wallet_balance ?? 0))}`, icon: "wallet" },
      { href: `${base}/credits`, label: "Credits adjustment", desc: `Balance ${profile.credits ?? 0} credits`, icon: "target" },
    ];
    if (!isAdminAccount) {
      if (status === "pending_approval") manageLinks.push({ href: `${base}/status/request_info`, label: "Request more information", desc: "Keep pending and ask for documents", icon: "info" });
      if (status === "pending_approval" || status === "pending_verification") manageLinks.push({ href: `${base}/status/reject`, label: "Reject registration", desc: "With a reason shown to the user", icon: "close", danger: true });
      if (status === "active") manageLinks.push({ href: `${base}/status/suspend`, label: "Suspend account", desc: "Sign them out until reactivated", icon: "lock", danger: true });
      if (status !== "deactivated") manageLinks.push({ href: `${base}/status/deactivate`, label: "Deactivate account", desc: "Close the account", icon: "eyeOff", danger: true });
      manageLinks.push({ href: `${base}/delete`, label: "Delete account", desc: "Remove the account and its login for good (old or duplicate users)", icon: "trash", danger: true });
    }
    body = (
      <SectionCard title="Manage account" flush actions={<span className="text-xs text-muted">The user is notified in-app (and by e-mail when enabled) about every change.</span>}>
        <DataTable
          rows={manageLinks}
          columns={[
            {
              label: "Action",
              render: (l) => (
                <div className="dtl-action">
                  <span className={`dtl-action-ic${l.danger ? " danger" : ""}`}>
                    <Icon name={l.icon} size={15} />
                  </span>
                  <b>{l.label}</b>
                </div>
              ),
            },
            { label: "What it does", render: (l) => <span className="text-muted">{l.desc}</span> },
            {
              label: "",
              render: (l) => (
                <Link href={l.href} className={`btn btn-sm ${l.danger ? "btn-outline-danger" : "btn-secondary"}`}>
                  Open <Icon name="chevronRight" size={12} />
                </Link>
              ),
            },
          ]}
        />
      </SectionCard>
    );
  }

  const needsDecision = !isAdminAccount && (status === "pending_approval" || status === "pending_verification" || status === "rejected" || status === "suspended" || status === "deactivated");

  return (
    <div className="aud">
      <div className="breadcrumb">
        <Link className="bc-link" href="/admin/users">
          All Users
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>{displayName(profile)}</span>
      </div>

      <div className="card mb-16 admin-user-hero">
        <div className="avatar sz-64">{displayName(profile).slice(0, 2).toUpperCase()}</div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="admin-user-hero-name">
            {displayName(profile)}
            <StatusBadge tone={ACCOUNT_STATUS_TONE[status]}>{ACCOUNT_STATUS_LABEL[status]}</StatusBadge>
            {creatorProfile?.verified && <StatusBadge tone="gold">Verified</StatusBadge>}
            {(creatorProfile?.featured || brandProfile?.featured) && <StatusBadge tone="info">Featured</StatusBadge>}
          </div>
          <div className="aud-meta">
            <span>{accountLabel(profile)}</span>
            {profile.username && <span>@{profile.username}</span>}
            {email && (
              <span>
                <Icon name="mail" size={12} /> {email}
              </span>
            )}
            {profile.mobile && (
              <span>
                <Icon name="phone" size={12} /> {profile.mobile}
              </span>
            )}
            {countryLabel && (
              <span>
                <Icon name="globe" size={12} /> {countryLabel}
              </span>
            )}
            <span>Joined {fmtDate(profile.created_at)}</span>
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
        {needsDecision && (
          <div className="aud-primary">
            {status === "suspended" || status === "deactivated" ? (
              <ActionForm action={changeAccountStatus.bind(null, id, "reactivate")} submitLabel="Reactivate account" submitClassName="btn btn-gold btn-sm" inline />
            ) : (
              <ActionForm action={changeAccountStatus.bind(null, id, "approve")} submitLabel="Approve & activate" submitClassName="btn btn-gold btn-sm" inline />
            )}
          </div>
        )}
      </div>

      {!isAdminAccount && <PasswordResetTools userId={id} name={displayName(profile)} />}

      <div className="grid grid-4 mb-16">
        <MetricCard label="Wallet Balance" value={fmtAdmin(Number(profile.wallet_balance ?? 0))} icon="wallet" />
        <MetricCard label="Credits" value={profile.credits ?? 0} icon="ai" />
        <MetricCard label="Membership" value={profile.membership_plan || "None"} icon="loyalty" note={profile.membership_expires_at ? `Until ${fmtDate(profile.membership_expires_at)}` : "No active plan"} />
        <MetricCard
          label={isCreator ? "Total Followers" : isBusiness ? "Campaigns" : "Collaborations"}
          value={isCreator ? totalFollowers.toLocaleString("en-IN") : isBusiness ? campaignCount ?? 0 : collabCount ?? 0}
          icon={isCreator ? "social" : isBusiness ? "campaigns" : "collab"}
          note={`${collabCount ?? 0} collaborations`}
        />
      </div>

      <div className="aud-tabs" role="tablist">
        {tabs.map((t) => (
          <Link key={t.key} href={tabHref(t.key)} role="tab" aria-selected={t.key === tab} className={`aud-tab${t.key === tab ? " active" : ""}`} scroll={false}>
            <Icon name={t.icon} size={14} />
            {t.label}
            {t.count !== undefined && <span className="aud-count">{t.count}</span>}
          </Link>
        ))}
      </div>

      <div className="aud-body">{body}</div>
    </div>
  );
}
