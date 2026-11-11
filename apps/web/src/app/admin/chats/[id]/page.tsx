import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getDealChat } from "@/lib/admin/chats";
import { displayName, isUuid } from "@/lib/admin/data";
import { logAdminAction } from "@/lib/admin/audit";
import { COLLAB_STAGE_TONE } from "@/lib/admin/status";
import { ActionForm } from "@/components/admin/ActionForm";
import { StatusBadge } from "@/components/admin/AdminUi";
import { DealChatViewer } from "@/components/admin/DealChatViewer";
import { Icon } from "@/components/icons/Icon";
import { fmtDateTime, initialsOf } from "@/lib/format";
import { COLLAB_STAGE_LABEL, type CollabStage } from "@brandgills/shared";
import { setChatLock } from "../../collaborations/actions";
import { getAdminMoney } from "@/lib/admin/money";

// Admin → Deal Chats → one conversation, in full.
export default async function AdminDealChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { fmtAdmin } = await getAdminMoney();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const admin = await getCurrentProfile();
  const chat = await getDealChat(id);
  if (!chat) notFound();

  // Opening a private conversation is recorded, so reviews stay accountable.
  await logAdminAction(admin.id, "chat.viewed", { entityType: "chat_thread", entityId: chat.threadId, metadata: { collaboration_id: chat.collaborationId } });

  const brandName = displayName(chat.brand);
  const creatorName = displayName(chat.creator);
  const files = chat.messages.filter((m) => m.type === "file").length;
  const deleted = chat.messages.filter((m) => m.deletedAt).length;
  const title = chat.campaignTitle ?? "Direct collaboration";

  return (
    <div className="dch">
      <div className="breadcrumb">
        <Link className="bc-link" href="/admin/chats">
          Deal Chats
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>{title}</span>
      </div>

      <section className="dct-head">
        <div className="dct-parties">
          <Link href={`/admin/users/${chat.brandId}`} className="dct-party">
            <span className="dch-av is-brand">{initialsOf(brandName)}</span>
            <span>
              <small>Brand</small>
              <b>{brandName}</b>
            </span>
          </Link>
          <span className="dct-link" aria-hidden>
            <Icon name="chatDouble" size={16} />
          </span>
          <Link href={`/admin/users/${chat.creatorId}`} className="dct-party">
            <span className="dch-av is-creator">{initialsOf(creatorName)}</span>
            <span>
              <small>Creator</small>
              <b>{creatorName}</b>
            </span>
          </Link>
        </div>
        <div className="dct-info">
          <h1>{title}</h1>
          <div className="dct-tags">
            {chat.stage && <StatusBadge tone={COLLAB_STAGE_TONE[chat.stage as CollabStage] ?? "neutral"}>{COLLAB_STAGE_LABEL[chat.stage as CollabStage] ?? chat.stage}</StatusBadge>}
            {chat.amount != null && <span className="dct-tag">{fmtAdmin(chat.amount)}</span>}
            <span className={`dct-tag${chat.locked ? " is-locked" : ""}`}>
              <Icon name={chat.locked ? "lock" : "chat"} size={11} /> {chat.locked ? "Chat locked" : "Chat open"}
            </span>
            <span className="dct-tag">Started {fmtDateTime(chat.startedAt)}</span>
          </div>
        </div>
        <div className="dct-actions">
          {chat.collaborationId && (
            <>
              <Link href={`/admin/collaborations/${chat.collaborationId}`} className="btn btn-secondary btn-sm">
                <Icon name="collab" size={13} /> Collaboration
              </Link>
              <Link href={`/admin/collaborations/${chat.collaborationId}/message`} className="btn btn-secondary btn-sm">
                <Icon name="send" size={13} /> Post a note
              </Link>
              {chat.locked ? (
                <ActionForm action={setChatLock.bind(null, chat.collaborationId, false)} submitLabel="Unlock chat" submitClassName="btn btn-gold btn-sm" inline />
              ) : (
                <ActionForm action={setChatLock.bind(null, chat.collaborationId, true)} submitLabel="Lock chat" submitClassName="btn btn-gold btn-sm" inline />
              )}
            </>
          )}
        </div>
      </section>

      <div className="dct-stats">
        <div>
          <b>{chat.messages.length}</b>
          <small>Messages</small>
        </div>
        <div>
          <b>{files}</b>
          <small>Files</small>
        </div>
        <div>
          <b>{deleted}</b>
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

      <DealChatViewer messages={chat.messages} title={title} brandName={brandName} creatorName={creatorName} />

      <p className="dch-note">
        <Icon name="shield" size={12} /> Only admins can see this page. Your visit was recorded in the audit log.
      </p>
    </div>
  );
}
