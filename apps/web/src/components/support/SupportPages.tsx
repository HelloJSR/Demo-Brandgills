import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon, type IconName } from "@/components/icons/Icon";
import { NewTicketForm, TicketReplyForm, type TicketPreset } from "./SupportForms";
import { getPublicProfilesByIds } from "@/lib/collaboration-data";
import { fmtDateTime, fmtRelativeTime } from "@/lib/format";
import { SUPPORT_CATEGORIES, type SupportCategory, type SupportMessage, type SupportTicket } from "@brandgills/shared";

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
  { label: "Payments & wallet", sub: "Payouts, escrow, credits", icon: "wallet", href: "?category=payment" },
  { label: "Report a problem", sub: "A dispute with a brand or creator", icon: "flag", href: "?category=dispute" },
  { label: "Account & login", sub: "Profile, access, verification", icon: "users", href: "?category=account" },
  { label: "Read the FAQ", sub: "Quick answers to common questions", icon: "info", href: "/faq" },
];
type StatusFilter = "all" | "open" | "resolved";

export async function SupportListPage({ searchParams }: { searchParams?: Promise<{ collab?: string; category?: string; subject?: string; status?: string }> } = {}) {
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
            <div className="fx-tabs" role="tablist">
              {(["all", "open", "resolved"] as StatusFilter[]).map((k) => (
                <Link key={k} href={k === "all" ? base : `${base}?status=${k}`} role="tab" aria-selected={status === k} className={status === k ? "active" : ""}>
                  {k === "all" ? "All" : k === "open" ? "Open" : "Resolved"} <span>{counts[k]}</span>
                </Link>
              ))}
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
            <div className="hs-list">
              {shown.map((t) => {
                const newReply = t.last_reply_by_staff && t.status !== "closed";
                return (
                  <Link href={`${base}/${t.id}`} className={`hs-ticket${newReply ? " unread" : ""}`} key={t.id}>
                    <span className="hs-ticket-ic">
                      <Icon name={CATEGORY_ICON[t.category] ?? "info"} size={15} />
                    </span>
                    <span className="hs-ticket-text">
                      <b>{t.subject}</b>
                      <small>
                        {t.category.replace(/_/g, " ")} · updated {fmtRelativeTime(t.updated_at)}
                      </small>
                    </span>
                    {newReply && <span className="hs-new">New reply</span>}
                    <span className={`badge badge-${STATUS_TONE[t.status]}`}>{STATUS_LABEL[t.status]}</span>
                    <Icon name="chevronRight" size={14} />
                  </Link>
                );
              })}
            </div>
          )}
        </section>
        <aside className="hs-new-card">
          <h3>Open a new ticket</h3>
          <p>Tell us what happened — include links or amounts if it&apos;s about a payment.</p>
          <NewTicketForm key={preset?.collaborationId ?? preset?.category ?? "new"} preset={preset} />
        </aside>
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
