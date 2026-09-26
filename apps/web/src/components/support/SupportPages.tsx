import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { NewTicketForm, TicketReplyForm, type TicketPreset } from "./SupportForms";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { fmtDateTime, fmtRelativeTime } from "@/lib/format";
import { SUPPORT_CATEGORIES, type SupportCategory, type SupportMessage, type SupportTicket } from "@brandgills/shared";

const STATUS_TONE: Record<string, string> = { open: "warning", in_progress: "info", resolved: "success", closed: "neutral" };
const STATUS_LABEL: Record<string, string> = { open: "Open", in_progress: "In progress", resolved: "Resolved", closed: "Closed" };

// Help & Support — shared by the Creator and Brand portals.
/** ?collab=<id>&category=dispute pre-fills the new-ticket form (Report a problem on a collaboration). */
export async function SupportListPage({ searchParams }: { searchParams?: Promise<{ collab?: string; category?: string; subject?: string }> } = {}) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const sp = (await searchParams) ?? {};
  let preset: TicketPreset | undefined;
  if (sp.collab || sp.category) {
    preset = {
      category: SUPPORT_CATEGORIES.includes(sp.category as SupportCategory) ? (sp.category as SupportCategory) : undefined,
      subject: sp.subject?.slice(0, 150),
    };
    if (sp.collab) {
      const { data: collab } = await supabase.from("collaborations").select("id, brand_id, creator_id").eq("id", sp.collab).maybeSingle();
      if (collab && (collab.brand_id === profile.id || collab.creator_id === profile.id)) {
        const otherId = collab.brand_id === profile.id ? collab.creator_id : collab.brand_id;
        const other = (await getPublicProfilesByIds([otherId])).get(otherId);
        preset.collaborationId = collab.id;
        preset.collaborationLabel = `Collaboration with ${other?.business_name || other?.full_name || "your partner"}`;
      }
    }
  }
  const { data } = await supabase.from("support_tickets").select("*").eq("profile_id", profile.id).order("updated_at", { ascending: false });
  const tickets = (data ?? []) as SupportTicket[];
  const base = `/${profile.account_type}/support`;

  return (
    <div>
      <PageHeader title="Help & Support" />
      <div className="admin-two-col">
        <div className="card">
          <div className="card-header">
            <h3>Your tickets</h3>
          </div>
          {tickets.length === 0 ? (
            <EmptyState icon="chat" title="No tickets yet" desc="Open a ticket and the BrandGills team will reply here." compact />
          ) : (
            tickets.map((t) => (
              <Link href={`${base}/${t.id}`} className="partner-row admin-link-row" key={t.id}>
                <div style={{ minWidth: 0 }}>
                  <div className="pr-name">{t.subject}</div>
                  <div className="text-xs text-muted">
                    Updated {fmtRelativeTime(t.updated_at)}
                    {t.last_reply_by_staff && t.status !== "closed" ? " · New reply from BrandGills" : ""}
                  </div>
                </div>
                <span className={`badge badge-${STATUS_TONE[t.status]}`}>{STATUS_LABEL[t.status]}</span>
              </Link>
            ))
          )}
        </div>
        <div className="card">
          <div className="card-header">
            <h3>Open a new ticket</h3>
          </div>
          <NewTicketForm key={preset?.collaborationId ?? "new"} preset={preset} />
        </div>
      </div>
    </div>
  );
}

export async function SupportTicketPage({ ticketId }: { ticketId: string }) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const { data: ticket } = await supabase.from("support_tickets").select("*").eq("id", ticketId).eq("profile_id", profile.id).maybeSingle<SupportTicket>();
  if (!ticket) notFound();
  const { data: messages } = await supabase.from("support_messages").select("*").eq("ticket_id", ticketId).order("created_at");

  return (
    <div>
      <PageHeader
        title={ticket.subject}
        actions={
          <Link href={`/${profile.account_type}/support`} className="btn btn-secondary btn-sm">
            <Icon name="chevronLeft" size={13} /> All tickets
          </Link>
        }
      />
      <div className="card">
        <div className="card-header">
          <h3>{ticket.subject}</h3>
          <span className={`badge badge-${STATUS_TONE[ticket.status]}`}>{STATUS_LABEL[ticket.status]}</span>
        </div>
        <div className="admin-chat-log">
          {((messages ?? []) as SupportMessage[]).map((m) => (
            <div className={`admin-chat-msg ${m.is_staff ? "brand" : "creator"}`} key={m.id}>
              <div className="admin-chat-meta">
                <b>{m.is_staff ? "BrandGills Support" : "You"}</b> · {fmtDateTime(m.created_at)}
              </div>
              <div className="admin-chat-body admin-prewrap">{m.body}</div>
            </div>
          ))}
        </div>
        <div className="form-section">
          {ticket.status === "closed" ? (
            <div className="text-sm text-muted">This ticket is closed. Open a new ticket if you need more help.</div>
          ) : (
            <TicketReplyForm ticketId={ticket.id} />
          )}
        </div>
      </div>
    </div>
  );
}
