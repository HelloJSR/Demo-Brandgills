import Link from "next/link";
import { RichText } from "@/components/ui/RichText";
import { plainText } from "@/lib/markdown-lite";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon, type IconName } from "@/components/icons/Icon";
import { NewTicketButton, TicketReplyForm, type TicketPreset } from "./SupportForms";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { fmtDate, fmtDateTime, fmtRelativeTime } from "@/lib/format";
import { SUPPORT_CATEGORY_LABEL, SUPPORT_PRIORITY_LABEL, ticketRef } from "@/lib/support-meta";
import { SUPPORT_CATEGORIES, type SupportCategory, type SupportMessage, type SupportTicket } from "@brandgills/shared";
import { MessageScreenshots } from "@/components/support/SupportScreenshots";

const STATUS_TONE: Record<string, string> = { open: "warning", in_progress: "info", resolved: "success", closed: "neutral" };
const STATUS_LABEL: Record<string, string> = { open: "Open", in_progress: "In progress", resolved: "Resolved", closed: "Closed" };

// Help & Support — shared by the Creator and Brand portals.
/** ?collab=<id>&category=dispute pre-fills the new-ticket form (Report a problem on a collaboration). */
const CATEGORY_ICON: Record<string, IconName> = {
  account: "users",
  payment: "wallet",
  campaign: "campaigns",
  collaboration: "collab",
  dispute: "flag",
  technical: "settings",
  feedback: "star",
  other: "info",
};
const QUICK_HELP: { label: string; sub: string; icon: IconName; href: string }[] = [
  { label: "Payments & wallet", sub: "Payouts, secured funds, credits", icon: "wallet", href: "?category=payment" },
  { label: "Report a problem", sub: "A dispute with a brand or creator", icon: "flag", href: "?category=dispute" },
  { label: "Account & login", sub: "Profile, access, verification", icon: "users", href: "?category=account" },
  { label: "Read the FAQ", sub: "Quick answers to common questions", icon: "info", href: "/faq" },
];
type StatusFilter = "all" | "open" | "resolved";

export async function SupportListPage({ searchParams }: { searchParams?: Promise<{ collab?: string; category?: string; subject?: string; message?: string; status?: string }> } = {}) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const sp = (await searchParams) ?? {};
  let preset: TicketPreset | undefined;
  if (sp.collab || sp.category) {
    preset = {
      category: SUPPORT_CATEGORIES.includes(sp.category as SupportCategory) ? (sp.category as SupportCategory) : undefined,
      subject: sp.subject?.slice(0, 150),
      message: sp.message?.slice(0, 1000),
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

  // Per-ticket thread summary (message count + latest message) and the
  // collaboration a ticket is linked to, for the detailed rows below.
  const ticketIds = tickets.map((t) => t.id);
  const collabIds = Array.from(new Set(tickets.map((t) => t.collaboration_id).filter((id): id is string => !!id)));
  const [{ data: msgRows }, { data: collabRows }] = await Promise.all([
    ticketIds.length
      ? supabase.from("support_messages").select("ticket_id, is_staff, body, created_at").in("ticket_id", ticketIds).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as Pick<SupportMessage, "ticket_id" | "is_staff" | "body" | "created_at">[] }),
    collabIds.length
      ? supabase.from("collaborations").select("id, brand_id, creator_id, campaign_id").in("id", collabIds)
      : Promise.resolve({ data: [] as { id: string; brand_id: string; creator_id: string; campaign_id: string | null }[] }),
  ]);
  const thread = new Map<string, { count: number; last: Pick<SupportMessage, "is_staff" | "body" | "created_at"> | null }>();
  for (const m of msgRows ?? []) {
    const t = thread.get(m.ticket_id) ?? { count: 0, last: null };
    t.count++;
    t.last ??= m; // rows arrive newest first
    thread.set(m.ticket_id, t);
  }
  const partnerIds = (collabRows ?? []).map((c) => (c.brand_id === profile.id ? c.creator_id : c.brand_id));
  const partners = await getPublicProfilesByIds(Array.from(new Set(partnerIds)));
  const collabLabel = new Map(
    (collabRows ?? []).map((c) => {
      const p = partners.get(c.brand_id === profile.id ? c.creator_id : c.brand_id);
      return [c.id, `Collaboration with ${p?.business_name || p?.full_name || "your partner"}`];
    }),
  );

  const status: StatusFilter = sp.status === "open" || sp.status === "resolved" ? sp.status : "all";
  const isOpen = (t: SupportTicket) => t.status === "open" || t.status === "in_progress";
  const shown = tickets.filter((t) => (status === "all" ? true : status === "open" ? isOpen(t) : !isOpen(t)));
  const counts = { all: tickets.length, open: tickets.filter(isOpen).length, resolved: tickets.filter((t) => !isOpen(t)).length };

  return (
    <div className="hs-page">
      <section className="wl-hero hs-hero">
        <div className="wl-hero-main">
          <span className="db-eyebrow">Help & support</span>
          <h1 className="hs-title">
            How can we <em>help</em>?
          </h1>
          <p>The BrandGills team replies here — usually within a few hours. Disputes and payment issues are handled first.</p>
        </div>
        <div className="hs-quick">
          {QUICK_HELP.map((q) => (
            <Link href={q.href.startsWith("?") ? `${base}${q.href}` : q.href} className="hs-quick-tile" key={q.label}>
              <span className="hs-quick-ic">
                <Icon name={q.icon} size={16} />
              </span>
              <span>
                <b>{q.label}</b>
                <small>{q.sub}</small>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <div className="hs-layout">
        <section className="hs-tickets">
          <div className="hs-tickets-head">
            <h3>Your tickets</h3>
            <div className="hs-tickets-actions">
              <div className="fx-tabs" role="tablist">
                {(["all", "open", "resolved"] as StatusFilter[]).map((k) => (
                  <Link key={k} href={k === "all" ? base : `${base}?status=${k}`} role="tab" aria-selected={status === k} className={status === k ? "active" : ""}>
                    {k === "all" ? "All" : k === "open" ? "Open" : "Resolved"} <span>{counts[k]}</span>
                  </Link>
                ))}
              </div>
              <NewTicketButton preset={preset} />
            </div>
          </div>
          {shown.length === 0 ? (
            <div className="fx-empty">
              <span className="fx-empty-ic">
                <Icon name="chat" size={22} />
              </span>
              <b>{tickets.length === 0 ? "No tickets yet" : "Nothing here"}</b>
              <p>{tickets.length === 0 ? "Open a ticket and the BrandGills team will reply here." : "Try another tab."}</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="dtable hs-table">
                <thead>
                  <tr>
                    <th>Ticket</th>
                    <th>Subject</th>
                    <th>Category</th>
                    <th>Priority</th>
                    <th>Status</th>
                    <th>Messages</th>
                    <th>Linked to</th>
                    <th>Opened</th>
                    <th>Updated</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((t) => {
                    const newReply = t.last_reply_by_staff && t.status !== "closed";
                    const th = thread.get(t.id);
                    const linked = t.collaboration_id ? collabLabel.get(t.collaboration_id) : null;
                    const href = `${base}/${t.id}`;
                    return (
                      <tr key={t.id} className={newReply ? "is-unread" : undefined}>
                        <td>
                          <span className="hs-ticket-ref">{ticketRef(t.id)}</span>
                        </td>
                        <td className="hs-td-subject">
                          <Link href={href} className="hs-subject">
                            {t.subject}
                          </Link>
                          {th?.last && (
                            <span className="hs-ticket-preview">
                              <em>{th.last.is_staff ? "BrandGills Support" : "You"}:</em> {plainText(th.last.body)}
                            </span>
                          )}
                        </td>
                        <td>
                          <span className="hs-cat">
                            <Icon name={CATEGORY_ICON[t.category] ?? "info"} size={13} />
                            {SUPPORT_CATEGORY_LABEL[t.category] ?? t.category}
                          </span>
                        </td>
                        <td>
                          <span className={`hs-prio ${t.priority}`}>{SUPPORT_PRIORITY_LABEL[t.priority] ?? t.priority}</span>
                        </td>
                        <td>
                          <span className="hs-status">
                            <span className={`badge badge-${STATUS_TONE[t.status]}`}>{STATUS_LABEL[t.status]}</span>
                            {newReply && <span className="hs-new">New reply</span>}
                          </span>
                        </td>
                        <td className="hs-td-num">{th?.count ?? 0}</td>
                        <td>{linked ?? <span className="text-muted">—</span>}</td>
                        <td className="hs-td-date">{fmtDate(t.created_at)}</td>
                        <td className="hs-td-date">{fmtRelativeTime(t.updated_at)}</td>
                        <td>
                          <Link href={href} className="btn btn-secondary btn-sm">
                            View <Icon name="chevronRight" size={12} />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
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
          <div>
            <h3>{ticket.subject}</h3>
            <div className="text-xs text-muted">
              {ticketRef(ticket.id)} · {SUPPORT_CATEGORY_LABEL[ticket.category] ?? ticket.category} · Opened {fmtDateTime(ticket.created_at)}
            </div>
          </div>
          <span className={`badge badge-${STATUS_TONE[ticket.status]}`}>{STATUS_LABEL[ticket.status]}</span>
        </div>
        <div className="admin-chat-log">
          {((messages ?? []) as SupportMessage[]).map((m) => (
            <div className={`admin-chat-msg ${m.is_staff ? "brand" : "creator"}`} key={m.id}>
              <div className="admin-chat-meta">
                <b>{m.is_staff ? "BrandGills Support" : "You"}</b> · {fmtDateTime(m.created_at)}
              </div>
              <RichText text={m.body} className="admin-chat-body" />
              <MessageScreenshots items={m.attachments} />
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
