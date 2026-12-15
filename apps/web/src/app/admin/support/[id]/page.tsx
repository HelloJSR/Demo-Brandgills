import Link from "next/link";
import { RichText } from "@/components/ui/RichText";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { ActionForm } from "@/components/admin/ActionForm";
import { KeyValueList, SectionCard, StatusBadge } from "@/components/admin/AdminUi";
import { displayName, getEmailsMap, getProfilesMap, humanize, isUuid } from "@/lib/admin/data";
import { SUPPORT_PRIORITY_TONE, SUPPORT_STATUS_TONE } from "@/lib/admin/status";
import { ROLE_LABEL } from "@/lib/nav-config";
import { fmtDateTime } from "@/lib/format";
import { SUPPORT_PRIORITIES, SUPPORT_STATUSES, type SupportMessage, type SupportTicket } from "@brandgills/shared";
import { adminReplyToTicket, updateTicket } from "../actions";
import { AiTextarea } from "@/components/ai/AiTextarea";
import { MessageScreenshots, ScreenshotField } from "@/components/support/SupportScreenshots";

export default async function AdminSupportTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();

  const { data: ticket } = await supabase.from("support_tickets").select("*").eq("id", id).maybeSingle<SupportTicket>();
  if (!ticket) notFound();
  const { data: messages } = await supabase.from("support_messages").select("*").eq("ticket_id", id).order("created_at");
  const msgs = (messages ?? []) as SupportMessage[];
  const [people, emails] = await Promise.all([
    getProfilesMap([ticket.profile_id, ticket.assigned_to, ...msgs.map((m) => m.sender_id)]),
    getEmailsMap([ticket.profile_id]),
  ]);
  const user = people.get(ticket.profile_id);

  return (
    <div>
      <PageHeader
        title={ticket.subject}
        actions={
          <Link href="/admin/support" className="btn btn-secondary btn-sm">
            <Icon name="chevronLeft" size={13} /> All tickets
          </Link>
        }
      />
      <div className="admin-two-col">
        <div>
          <SectionCard title={ticket.subject} actions={<StatusBadge tone={SUPPORT_STATUS_TONE[ticket.status]}>{humanize(ticket.status)}</StatusBadge>}>
            <div className="admin-chat-log">
              {msgs.map((m) => (
                <div className={`admin-chat-msg ${m.is_staff ? "brand" : "creator"}`} key={m.id}>
                  <div className="admin-chat-meta">
                    <b>{m.is_staff ? `Support (${displayName(people.get(m.sender_id ?? ""))})` : displayName(user)}</b> · {fmtDateTime(m.created_at)}
                  </div>
                  <RichText text={m.body} className="admin-chat-body" />
                  <MessageScreenshots items={m.attachments} />
                </div>
              ))}
            </div>
            <div className="form-section">
              <ActionForm action={adminReplyToTicket.bind(null, id)} submitLabel="Send reply">
                <div className="field">
                  <AiTextarea name="body" suggest="admin_support_reply" rows={4} placeholder="Reply to the user (also e-mailed when e-mail is enabled)" />
                </div>
                <ScreenshotField />
                <div className="field">
                  <label>Then set status to</label>
                  <select name="status" defaultValue={ticket.status === "open" ? "in_progress" : ticket.status}>
                    {SUPPORT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {humanize(s)}
                      </option>
                    ))}
                  </select>
                </div>
              </ActionForm>
            </div>
          </SectionCard>
        </div>
        <div>
          <SectionCard title="Ticket">
            <KeyValueList
              items={[
                {
                  label: "From",
                  value: (
                    <Link className="link" href={`/admin/users/${ticket.profile_id}`}>
                      {displayName(user)}
                    </Link>
                  ),
                },
                { label: "Role", value: user ? ROLE_LABEL[user.account_type] : null },
                { label: "E-mail", value: emails.get(ticket.profile_id) },
                { label: "Category", value: humanize(ticket.category) },
                { label: "Priority", value: <StatusBadge tone={SUPPORT_PRIORITY_TONE[ticket.priority]}>{humanize(ticket.priority)}</StatusBadge> },
                { label: "Assigned to", value: ticket.assigned_to ? displayName(people.get(ticket.assigned_to)) : "Unassigned" },
                {
                  label: "Collaboration",
                  value: ticket.collaboration_id ? (
                    <Link className="link" href={`/admin/collaborations/${ticket.collaboration_id}`}>
                      Open collaboration
                    </Link>
                  ) : null,
                },
                { label: "Opened", value: fmtDateTime(ticket.created_at) },
              ]}
            />
          </SectionCard>
          <SectionCard title="Update">
            <ActionForm action={updateTicket.bind(null, id)} submitLabel="Save">
              <div className="field">
                <label>Status</label>
                <select name="status" defaultValue={ticket.status}>
                  {SUPPORT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {humanize(s)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Priority</label>
                <select name="priority" defaultValue={ticket.priority}>
                  {SUPPORT_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {humanize(p)}
                    </option>
                  ))}
                </select>
              </div>
            </ActionForm>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
