import Link from "next/link";
import { AgreementVersions } from "@/components/agreements/AgreementVersions";
import type { AgreementVersion } from "@/lib/agreement-data";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { Icon } from "@/components/icons/Icon";
import { ActionForm } from "@/components/admin/ActionForm";
import { KeyValueList, SectionCard, StatusBadge } from "@/components/admin/AdminUi";
import { displayName, getProfilesMap, humanize, isUuid } from "@/lib/admin/data";
import { AGREEMENT_STATUS_TONE, COLLAB_STAGE_TONE, DELIVERABLE_STATUS_TONE } from "@/lib/admin/status";
import { commissionPctFor, getPlatformSettings, platformFeeFor } from "@/lib/platform-settings";
import { fmtDate, fmtDateTime, fmtAdmin } from "@/lib/format";
import { COLLAB_STAGE_LABEL, type CollabStage } from "@brandgills/shared";
import { setChatLock } from "../actions";

import { CLOSED_STAGES, ESCROW_HELD_STAGES } from "./load";

interface ChatMessageRow {
  id: string;
  sender_id: string | null;
  type: string;
  body: string | null;
  file: { name?: string } | null;
  offer: { amount?: number } | null;
  deleted_at: string | null;
  created_at: string;
}

export default async function AdminCollaborationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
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

  const [{ data: agreements }, { data: deliverables }, { data: payments }, { data: thread }, settings] = await Promise.all([
    supabase.from("agreements").select("id, status, amount, created_at, sent_at, signed_brand_at, signed_creator_at").eq("collaboration_id", id).order("created_at", { ascending: false }),
    supabase.from("deliverables").select("id, type, status, due_date, submission_url, feedback, updated_at").eq("collaboration_id", id).order("created_at"),
    supabase.from("wallet_transactions").select("id, profile_id, type, description, amount, direction, platform_fee, created_at").eq("collaboration_id", id).order("created_at"),
    supabase.from("chat_threads").select("id, locked").eq("collaboration_id", id).maybeSingle(),
    getPlatformSettings(),
  ]);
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
      scopeOfWork: v.scope_of_work,
      deliverablesText: v.deliverables_text,
      paymentTerms: v.payment_terms,
      usageRights: v.usage_rights,
      additionalTerms: v.additional_terms,
      createdAt: v.created_at,
    }))
    .sort((a, b) => a.version - b.version);

  const { data: messages } = thread
    ? await supabase
        .from("chat_messages")
        .select("id, sender_id, type, body, file, offer, deleted_at, created_at")
        .eq("thread_id", thread.id)
        .order("created_at", { ascending: false })
        .limit(100)
    : { data: [] };
  const chat = ((messages ?? []) as ChatMessageRow[]).reverse();
  const people = await getProfilesMap([c.brand_id, c.creator_id, ...chat.map((m) => m.sender_id)]);

  const amount = Number(c.amount ?? 0);
  const pct = commissionPctFor(settings, c.campaigns?.campaign_type);
  const fee = platformFeeFor(amount, pct);
  const escrowHeld = ESCROW_HELD_STAGES.includes(c.stage);
  const closed = CLOSED_STAGES.includes(c.stage);

  return (
    <div>
      <PageHeader
        title="Collaboration"
        actions={
          <Link href="/admin/collaborations" className="btn btn-secondary btn-sm">
            <Icon name="chevronLeft" size={13} /> All collaborations
          </Link>
        }
      />

      <div className="admin-two-col">
        <div>
          <SectionCard title="Overview" actions={<StatusBadge tone={COLLAB_STAGE_TONE[c.stage] ?? "neutral"}>{COLLAB_STAGE_LABEL[c.stage] ?? c.stage}</StatusBadge>}>
            <KeyValueList
              items={[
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
                { label: "Agreed amount", value: fmtAdmin(amount) },
                { label: `Platform fee (${pct}%)`, value: fmtAdmin(fee) },
                { label: "Creator receives", value: fmtAdmin(amount - fee) },
                { label: "Platform", value: c.platform },
                { label: "Deadline", value: c.deadline ? fmtDate(c.deadline) : null },
                { label: "Started", value: fmtDateTime(c.created_at) },
                { label: "Last update", value: fmtDateTime(c.updated_at) },
              ]}
            />
          </SectionCard>

          <SectionCard title="Agreements" flush>
            <DataTable
              rows={(agreements ?? []) as { id: string; status: string; amount: number; created_at: string; sent_at: string | null; signed_brand_at: string | null; signed_creator_at: string | null }[]}
              emptyTitle="No agreement generated yet"
              columns={[
                { label: "Created", render: (a) => fmtDate(a.created_at) },
                { label: "Amount", render: (a) => fmtAdmin(Number(a.amount)) },
                { label: "Status", render: (a) => <StatusBadge tone={AGREEMENT_STATUS_TONE[a.status] ?? "neutral"}>{humanize(a.status)}</StatusBadge> },
                { label: "Brand signed", render: (a) => (a.signed_brand_at ? fmtDate(a.signed_brand_at) : "—") },
                { label: "Creator signed", render: (a) => (a.signed_creator_at ? fmtDate(a.signed_creator_at) : "—") },
              ]}
            />
          </SectionCard>

          {versions.length > 0 && <AgreementVersions versions={versions} country="AE" />}

          <SectionCard title="Deliverables" flush>
            <DataTable
              rows={(deliverables ?? []) as { id: string; type: string; status: string; due_date: string | null; submission_url: string | null; feedback: string | null; updated_at: string }[]}
              emptyTitle="No deliverables yet"
              columns={[
                { label: "Type", render: (d) => d.type },
                { label: "Status", render: (d) => <StatusBadge tone={DELIVERABLE_STATUS_TONE[d.status] ?? "neutral"}>{humanize(d.status)}</StatusBadge> },
                { label: "Due", render: (d) => (d.due_date ? fmtDate(d.due_date) : "—") },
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
              ]}
            />
          </SectionCard>

          <SectionCard title="Payments" flush>
            <DataTable
              rows={(payments ?? []) as { id: string; profile_id: string; type: string; description: string; amount: number; direction: string; platform_fee: number | null; created_at: string }[]}
              emptyTitle="No payments recorded"
              columns={[
                { label: "Date", render: (p) => fmtDate(p.created_at) },
                { label: "Account", render: (p) => displayName(people.get(p.profile_id)) },
                { label: "Type", render: (p) => humanize(p.type) },
                {
                  label: "Amount",
                  render: (p) => (
                    <span className={p.direction === "credit" ? "admin-amount-in" : "admin-amount-out"}>
                      {p.direction === "credit" ? "+" : "−"}
                      {fmtAdmin(Number(p.amount))}
                    </span>
                  ),
                },
                { label: "Fee", render: (p) => (p.platform_fee != null ? fmtAdmin(Number(p.platform_fee)) : "—") },
              ]}
            />
          </SectionCard>

          <SectionCard title={`Chat Transcript${thread?.locked ? " (locked)" : ""}`}>
            {thread && (
              <Link href={`/admin/chats/${thread.id}`} className="btn btn-secondary btn-sm mb-12">
                <Icon name="chatDouble" size={13} /> Open full chat — every message, file and deleted message
              </Link>
            )}
            {!thread ? (
              <div className="text-sm text-muted">No chat thread yet.</div>
            ) : chat.length === 0 ? (
              <div className="text-sm text-muted">No messages yet.</div>
            ) : (
              <div className="admin-chat-log">
                {chat.map((m) => {
                  const who = m.sender_id ? displayName(people.get(m.sender_id)) : "System";
                  const side = m.sender_id === c.brand_id ? "brand" : m.sender_id === c.creator_id ? "creator" : "system";
                  const text = m.deleted_at
                    ? "(message deleted)"
                    : m.type === "file"
                      ? `📎 ${m.file?.name ?? "File"}`
                      : m.type === "offer"
                        ? `Offer${m.offer?.amount ? `: ${fmtAdmin(Number(m.offer.amount))}` : ""}${m.body ? ` — ${m.body}` : ""}`
                        : m.type === "agreement"
                          ? "📄 Agreement shared"
                          : m.type === "campaign_details"
                            ? "Campaign details shared"
                            : m.body ?? "";
                  return (
                    <div className={`admin-chat-msg ${side}`} key={m.id}>
                      <div className="admin-chat-meta">
                        <b>{who}</b> · {fmtDateTime(m.created_at)}
                      </div>
                      <div className="admin-chat-body">{text}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        </div>

        <div>
          <SectionCard title="Admin actions">
            <p className="text-xs text-muted mb-12">Each action opens its own page; both parties are notified.</p>
            {thread && (
              <div className="adm-manage-primary">
                {thread.locked ? (
                  <ActionForm action={setChatLock.bind(null, id, false)} submitLabel="Unlock chat" submitClassName="btn btn-secondary btn-sm" inline />
                ) : (
                  <ActionForm action={setChatLock.bind(null, id, true)} submitLabel="Lock chat" submitClassName="btn btn-secondary btn-sm" inline />
                )}
              </div>
            )}
            <div className="adm-manage-list">
              {thread && (
                <Link href={`/admin/collaborations/${id}/message`} className="adm-manage-link">
                  <span className="adm-manage-icon">
                    <Icon name="chat" size={14} />
                  </span>
                  <span className="adm-manage-text">
                    <b>Message both parties</b>
                    <span>Post a note into their chat</span>
                  </span>
                  <Icon name="chevronRight" size={13} />
                </Link>
              )}
              {escrowHeld && (
                <Link href={`/admin/collaborations/${id}/release`} className="adm-manage-link">
                  <span className="adm-manage-icon">
                    <Icon name="wallet" size={14} />
                  </span>
                  <span className="adm-manage-text">
                    <b>Release payout (dispute)</b>
                    <span>
                      {fmtAdmin(amount - fee)} to the creator after {pct}% fee
                    </span>
                  </span>
                  <Icon name="chevronRight" size={13} />
                </Link>
              )}
              {!closed && (
                <Link href={`/admin/collaborations/${id}/cancel`} className="adm-manage-link danger">
                  <span className="adm-manage-icon">
                    <Icon name="close" size={14} />
                  </span>
                  <span className="adm-manage-text">
                    <b>Cancel collaboration</b>
                    <span>{escrowHeld ? `Optionally refund ${fmtAdmin(amount)} escrow` : "Notify both parties and lock chat"}</span>
                  </span>
                  <Icon name="chevronRight" size={13} />
                </Link>
              )}
              {!thread && !escrowHeld && closed && <div className="text-sm text-muted">No actions available — this collaboration is closed.</div>}
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
