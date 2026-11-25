import Link from "next/link";
import { AgreementVersions } from "@/components/agreements/AgreementVersions";
import type { AgreementVersion } from "@/lib/agreement-data";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DataTable } from "@/components/ui/DataTable";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { Icon, type IconName } from "@/components/icons/Icon";
import { ActionForm } from "@/components/admin/ActionForm";
import { DetailsTable, SectionCard, StatusBadge } from "@/components/admin/AdminUi";
import { displayName, getProfilesMap, humanize, isUuid } from "@/lib/admin/data";
import { AGREEMENT_STATUS_TONE, COLLAB_STAGE_TONE, DELIVERABLE_STATUS_TONE } from "@/lib/admin/status";
import { brandFeePctFor, commissionPctFor, getPlatformSettings, platformFeeFor } from "@/lib/platform-settings";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { COLLAB_STAGE_LABEL, type CollabStage, type Profile } from "@brandgills/shared";
import { setChatLock } from "../actions";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getDealChat } from "@/lib/admin/chats";
import { logAdminAction } from "@/lib/admin/audit";
import { DealChatViewer } from "@/components/admin/DealChatViewer";

import { CLOSED_STAGES, ESCROW_HELD_STAGES } from "./load";
import { getAdminMoney } from "@/lib/admin/money";
import { hideContacts } from "@/lib/agreement-template";

type TabKey = "overview" | "agreements" | "deliverables" | "payments" | "chat" | "actions";

interface AgreementRow {
  id: string;
  status: string;
  amount: number;
  created_at: string;
  sent_at: string | null;
  signed_brand_at: string | null;
  signed_creator_at: string | null;
}
interface DeliverableRow {
  id: string;
  type: string;
  status: string;
  due_date: string | null;
  submission_url: string | null;
  feedback: string | null;
  updated_at: string;
}
interface PaymentRow {
  id: string;
  profile_id: string;
  type: string;
  description: string;
  amount: number;
  direction: string;
  platform_fee: number | null;
  created_at: string;
}

export default async function AdminCollaborationDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { fmtAdmin, moneyIcon } = await getAdminMoney();
  const { id } = await params;
  const { tab: tabParam } = await searchParams;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();

  const { data: collab } = await supabase
    .from("collaborations")
    .select("id, brand_id, creator_id, campaign_id, stage, amount, platform, deadline, created_at, updated_at, campaigns(title, campaign_type)")
    .eq("id", id)
    .maybeSingle();
  if (!collab) notFound();
  const c = collab as unknown as {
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
    campaigns: { title: string; campaign_type: string } | null;
  };

  // Always needed: the chat thread, the fee rules, and the counts for the tab badges.
  const [{ data: thread }, settings, { count: agreementCount }, { count: deliverableCount }, { count: paymentCount }] = await Promise.all([
    supabase.from("chat_threads").select("id, locked").eq("collaboration_id", id).maybeSingle(),
    getPlatformSettings(),
    supabase.from("agreements").select("id", { count: "exact", head: true }).eq("collaboration_id", id),
    supabase.from("deliverables").select("id", { count: "exact", head: true }).eq("collaboration_id", id),
    supabase.from("wallet_transactions").select("id", { count: "exact", head: true }).eq("collaboration_id", id),
  ]);
  const { count: messageCount } = thread ? await supabase.from("chat_messages").select("id", { count: "exact", head: true }).eq("thread_id", thread.id) : { count: 0 };

  const amount = Number(c.amount ?? 0);
  const pct = commissionPctFor(settings, c.campaigns?.campaign_type);
  const fee = platformFeeFor(amount, pct);
  const { data: payer } = await supabase.from("profiles").select("account_type, metadata").eq("id", c.brand_id).maybeSingle();
  const brandPct = brandFeePctFor(settings, payer as Pick<Profile, "account_type" | "metadata"> | null);
  const brandFee = platformFeeFor(amount, brandPct);
  const escrowHeld = ESCROW_HELD_STAGES.includes(c.stage);
  const closed = CLOSED_STAGES.includes(c.stage);
  const base = `/admin/collaborations/${id}`;

  const tabs: { key: TabKey; label: string; icon: IconName; count?: number }[] = [
    { key: "overview", label: "Overview", icon: "dashboard" },
    { key: "agreements", label: "Agreements", icon: "agreement", count: agreementCount ?? 0 },
    { key: "deliverables", label: "Deliverables", icon: "upload", count: deliverableCount ?? 0 },
    { key: "payments", label: "Payments", icon: "wallet", count: paymentCount ?? 0 },
    { key: "chat", label: "Chat", icon: "chatDouble", count: messageCount ?? 0 },
    { key: "actions", label: "Admin actions", icon: "settings" },
  ];
  const tab: TabKey = tabs.some((t) => t.key === tabParam) ? (tabParam as TabKey) : "overview";
  const tabHref = (t: TabKey) => (t === "overview" ? base : `${base}?tab=${t}`);

  // ---- the open tab's data ----
  let body: React.ReactNode = null;

  if (tab === "overview") {
    const people = await getProfilesMap([c.brand_id, c.creator_id]);
    body = (
      <SectionCard title="Overview" flush>
        <DetailsTable
          groups={[
            {
              title: "Parties",
              icon: "users",
              rows: [
                {
                  label: "Brand",
                  value: (
                    <Link className="link" href={`/admin/users/${c.brand_id}`}>
                      {displayName(people.get(c.brand_id))}
                    </Link>
                  ),
                },
                {
                  label: "Creator",
                  value: (
                    <Link className="link" href={`/admin/users/${c.creator_id}`}>
                      {displayName(people.get(c.creator_id))}
                    </Link>
                  ),
                },
                {
                  label: "Campaign",
                  value: c.campaign_id ? (
                    <Link className="link" href={`/admin/campaigns/${c.campaign_id}`}>
                      {c.campaigns?.title ?? "View campaign"}
                    </Link>
                  ) : (
                    "Direct invite"
                  ),
                },
              ],
            },
            {
              title: "Money",
              icon: "wallet",
              rows: [
                { label: "Agreed amount", value: fmtAdmin(amount) },
                { label: `Creator fee (${pct}%, on withdrawal)`, value: fmtAdmin(fee) },
                { label: "Paid to the creator's wallet", value: fmtAdmin(amount) },
                { label: `Brand fee (${brandPct}%)`, value: fmtAdmin(brandFee) },
                { label: "Brand pays", value: fmtAdmin(amount + brandFee) },
                { label: "BrandGills earns", value: fmtAdmin(fee + brandFee) },
                { label: "Funds", value: <StatusBadge tone={escrowHeld ? "warning" : "neutral"}>{escrowHeld ? "Secured" : "Not secured"}</StatusBadge> },
              ],
            },
            {
              title: "Timeline",
              icon: "clock",
              rows: [
                { label: "Stage", value: <StatusBadge tone={COLLAB_STAGE_TONE[c.stage] ?? "neutral"}>{COLLAB_STAGE_LABEL[c.stage] ?? c.stage}</StatusBadge> },
                { label: "Platform", value: c.platform },
                { label: "Deadline", value: c.deadline ? fmtDate(c.deadline) : null },
                { label: "Started", value: fmtDateTime(c.created_at) },
                { label: "Last update", value: fmtDateTime(c.updated_at) },
              ],
            },
          ]}
        />
      </SectionCard>
    );
  }

  if (tab === "agreements") {
    const { data: agreements } = await supabase
      .from("agreements")
      .select("id, status, amount, created_at, sent_at, signed_brand_at, signed_creator_at")
      .eq("collaboration_id", id)
      .order("created_at", { ascending: false });
    // Version history (migration 0043) — empty if the table isn't there yet.
    type VersionRow = { version: number; amount: number; scope_of_work: string | null; deliverables_text: string | null; payment_terms: string | null; usage_rights: string | null; additional_terms: string | null; created_at: string };
    const latestAgreementId = (agreements ?? [])[0]?.id as string | undefined;
    const { data: versionRows } = latestAgreementId
      ? await supabase.from("agreement_versions").select("version, amount, scope_of_work, deliverables_text, payment_terms, usage_rights, additional_terms, created_at").eq("agreement_id", latestAgreementId)
      : { data: null };
    const versions: AgreementVersion[] = ((versionRows ?? []) as VersionRow[])
      .map((v) => ({
        version: v.version,
        amount: Number(v.amount),
        scopeOfWork: hideContacts(v.scope_of_work),
        deliverablesText: hideContacts(v.deliverables_text),
        paymentTerms: hideContacts(v.payment_terms),
        usageRights: hideContacts(v.usage_rights),
        additionalTerms: hideContacts(v.additional_terms),
        createdAt: v.created_at,
      }))
      .sort((a, b) => a.version - b.version);
    body = (
      <>
        <SectionCard title="Agreements" flush>
          <DataTable<AgreementRow>
            rows={(agreements ?? []) as AgreementRow[]}
            emptyTitle="No agreement generated yet"
            columns={[
              { label: "Created", render: (a) => fmtDate(a.created_at), nowrap: true },
              { label: "Amount", render: (a) => fmtAdmin(Number(a.amount)), align: "right" as const, nowrap: true },
              { label: "Status", render: (a) => <StatusBadge tone={AGREEMENT_STATUS_TONE[a.status] ?? "neutral"}>{humanize(a.status)}</StatusBadge> },
              { label: "Sent", render: (a) => (a.sent_at ? fmtDate(a.sent_at) : "—"), nowrap: true },
              { label: "Brand signed", render: (a) => (a.signed_brand_at ? fmtDate(a.signed_brand_at) : "—"), nowrap: true },
              { label: "Creator signed", render: (a) => (a.signed_creator_at ? fmtDate(a.signed_creator_at) : "—"), nowrap: true },
            ]}
          />
        </SectionCard>
        {versions.length > 0 && <AgreementVersions versions={versions} country="AE" />}
      </>
    );
  }

  if (tab === "deliverables") {
    const { data } = await supabase.from("deliverables").select("id, type, status, due_date, submission_url, feedback, updated_at").eq("collaboration_id", id).order("created_at");
    body = (
      <SectionCard title="Deliverables" flush>
        <DataTable<DeliverableRow>
          rows={(data ?? []) as DeliverableRow[]}
          emptyTitle="No deliverables yet"
          columns={[
            { label: "Type", render: (d) => <b>{d.type}</b> },
            { label: "Status", render: (d) => <StatusBadge tone={DELIVERABLE_STATUS_TONE[d.status] ?? "neutral"}>{humanize(d.status)}</StatusBadge> },
            { label: "Due", render: (d) => (d.due_date ? fmtDate(d.due_date) : "—"), nowrap: true },
            {
              label: "Submission",
              render: (d) =>
                d.submission_url ? (
                  <a className="link" href={d.submission_url} target="_blank" rel="noreferrer">
                    Open
                  </a>
                ) : (
                  "—"
                ),
            },
            { label: "Feedback", render: (d) => d.feedback || "—" },
            { label: "Updated", render: (d) => fmtDateTime(d.updated_at), nowrap: true },
          ]}
        />
      </SectionCard>
    );
  }

  if (tab === "payments") {
    const { data } = await supabase.from("wallet_transactions").select("id, profile_id, type, description, amount, direction, platform_fee, created_at").eq("collaboration_id", id).order("created_at");
    const rows = (data ?? []) as PaymentRow[];
    const people = await getProfilesMap(rows.map((p) => p.profile_id));
    body = (
      <SectionCard title="Payments" flush>
        <DataTable<PaymentRow>
          rows={rows}
          emptyTitle="No payments recorded"
          columns={[
            { label: "Date", render: (p) => fmtDateTime(p.created_at), nowrap: true },
            { label: "Account", render: (p) => displayName(people.get(p.profile_id)) },
            { label: "Type", render: (p) => <StatusBadge tone={p.direction === "credit" ? "success" : "neutral"}>{humanize(p.type)}</StatusBadge> },
            { label: "Description", render: (p) => p.description },
            {
              label: "Amount",
              render: (p) => (
                <span className={p.direction === "credit" ? "admin-amount-in" : "admin-amount-out"}>
                  {p.direction === "credit" ? "+" : "−"}
                  {fmtAdmin(Number(p.amount))}
                </span>
              ),
            },
            { label: "Fee", render: (p) => (p.platform_fee != null && Number(p.platform_fee) > 0 ? fmtAdmin(Number(p.platform_fee)) : "—"), align: "right" as const, nowrap: true },
          ]}
        />
      </SectionCard>
    );
  }

  if (tab === "chat") {
    const chat = thread ? await getDealChat(thread.id) : null;
    if (chat) {
      // Opening a private conversation is recorded, so reviews stay accountable.
      const me = await getCurrentProfile();
      await logAdminAction(me.id, "chat.viewed", { entityType: "chat_thread", entityId: chat.threadId, metadata: { collaboration_id: id } });
    }
    body = !thread || !chat ? (
      <SectionCard title="Chat">
        <div className="text-sm text-muted">No chat thread yet.</div>
      </SectionCard>
    ) : (
      <div className="dch">
        <div className="dct-stats">
          <div>
            <b>{chat.messages.length}</b>
            <small>Messages</small>
          </div>
          <div>
            <b>{chat.messages.filter((m) => m.type === "file").length}</b>
            <small>Files</small>
          </div>
          <div>
            <b>{chat.messages.filter((m) => m.deletedAt).length}</b>
            <small>Deleted (kept for review)</small>
          </div>
          <div>
            <b>{chat.brandLastReadAt ? fmtDateTime(chat.brandLastReadAt) : "—"}</b>
            <small>Brand last read</small>
          </div>
          <div>
            <b>{chat.creatorLastReadAt ? fmtDateTime(chat.creatorLastReadAt) : "—"}</b>
            <small>Creator last read</small>
          </div>
        </div>
        <DealChatViewer messages={chat.messages} title={c.campaigns?.title ?? "Direct collaboration"} brandName={displayName(chat.brand)} creatorName={displayName(chat.creator)} />
        <p className="dch-note">
          <Icon name="shield" size={12} /> Only admins can see this. Your visit was recorded in the audit log.
        </p>
      </div>
    );
  }

  if (tab === "actions") {
    const actions: { href: string; label: string; desc: string; icon: IconName; danger?: boolean }[] = [
      ...(thread ? [{ href: `${base}/message`, label: "Message both parties", desc: "Post a note into their chat", icon: "chat" as IconName }] : []),
      ...(escrowHeld ? [{ href: `${base}/release`, label: "Release payout (dispute)", desc: `${fmtAdmin(amount)} to the creator's wallet (their ${pct}% fee is taken when they withdraw)`, icon: "wallet" as IconName }] : []),
      ...(!closed ? [{ href: `${base}/cancel`, label: "Cancel collaboration", desc: escrowHeld ? `Optionally refund ${fmtAdmin(amount)} of secured funds` : "Notify both parties and lock chat", icon: "close" as IconName, danger: true }] : []),
    ];
    body = (
      <SectionCard title="Admin actions" flush actions={<span className="text-xs text-muted">Each action opens its own page; both parties are notified.</span>}>
        <DataTable
          rows={[
            ...(thread ? [{ kind: "lock" as const }] : []),
            ...actions.map((a) => ({ kind: "link" as const, ...a })),
          ]}
          emptyTitle="No actions available"
          emptyDesc="This collaboration is closed and has no chat."
          columns={[
            {
              label: "Action",
              render: (r) =>
                r.kind === "lock" ? (
                  <div className="dtl-action">
                    <span className="dtl-action-ic">
                      <Icon name="lock" size={15} />
                    </span>
                    <b>{thread?.locked ? "Unlock chat" : "Lock chat"}</b>
                  </div>
                ) : (
                  <div className="dtl-action">
                    <span className={`dtl-action-ic${r.danger ? " danger" : ""}`}>
                      <Icon name={r.icon} size={15} />
                    </span>
                    <b>{r.label}</b>
                  </div>
                ),
            },
            { label: "What it does", render: (r) => <span className="text-muted">{r.kind === "lock" ? (thread?.locked ? "Let both parties write again" : "Stop both parties from sending new messages") : r.desc}</span> },
            {
              label: "",
              render: (r) =>
                r.kind === "lock" ? (
                  <ActionForm action={setChatLock.bind(null, id, !thread?.locked)} submitLabel={thread?.locked ? "Unlock chat" : "Lock chat"} submitClassName="btn btn-secondary btn-sm" inline />
                ) : (
                  <Link href={r.href} className={`btn btn-sm ${r.danger ? "btn-outline-danger" : "btn-secondary"}`}>
                    Open <Icon name="chevronRight" size={12} />
                  </Link>
                ),
            },
          ]}
        />
      </SectionCard>
    );
  }

  const people = await getProfilesMap([c.brand_id, c.creator_id]);

  return (
    <div className="aud">
      <div className="breadcrumb">
        <Link className="bc-link" href="/admin/collaborations">
          Collaborations
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>
          {displayName(people.get(c.brand_id))} → {displayName(people.get(c.creator_id))}
        </span>
      </div>

      <div className="card mb-16 admin-user-hero">
        <div className="avatar sz-64">
          <Icon name="collab" size={26} />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="admin-user-hero-name">
            {c.campaigns?.title ?? "Direct collaboration"}
            <StatusBadge tone={COLLAB_STAGE_TONE[c.stage] ?? "neutral"}>{COLLAB_STAGE_LABEL[c.stage] ?? c.stage}</StatusBadge>
            {thread?.locked && <StatusBadge tone="neutral">Chat locked</StatusBadge>}
          </div>
          <div className="aud-meta">
            <Link className="link" href={`/admin/users/${c.brand_id}`}>
              <Icon name="building" size={12} /> {displayName(people.get(c.brand_id))}
            </Link>
            <Link className="link" href={`/admin/users/${c.creator_id}`}>
              <Icon name="creators" size={12} /> {displayName(people.get(c.creator_id))}
            </Link>
            {c.platform && <span>{c.platform}</span>}
            <span>Started {fmtDate(c.created_at)}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-4 mb-16">
        <MetricCard label="Agreed Amount" value={fmtAdmin(amount)} icon="wallet" note={escrowHeld ? "Funds secured" : "Funds not secured yet"} />
        <MetricCard label={`Creator fee (${pct}%, on withdrawal)`} value={fmtAdmin(fee)} icon="target" />
        <MetricCard label="Paid to the creator's wallet" value={fmtAdmin(amount)} icon={moneyIcon} />
        <MetricCard label="Deadline" value={c.deadline ? fmtDate(c.deadline) : "Not set"} icon="clock" note={`Updated ${fmtDate(c.updated_at)}`} />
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
