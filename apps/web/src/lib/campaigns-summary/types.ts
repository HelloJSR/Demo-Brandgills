import type { WaButton, WaHeaderType } from "@/lib/whatsapp/types";

// AI Content Studio → Campaigns: every email and WhatsApp campaign in one list.
// Shared by the server (lib/campaigns-summary/data.ts) and the page (StudioCampaigns).

export type SummaryStatus = "running" | "scheduled" | "completed" | "draft" | "cancelled" | "failed";
export type SummaryChannel = "email" | "whatsapp";

export const SUMMARY_STATUS: Record<SummaryStatus, { label: string; tone: string }> = {
  running: { label: "Running", tone: "warning" },
  scheduled: { label: "Scheduled", tone: "info" },
  completed: { label: "Completed", tone: "success" },
  draft: { label: "Draft", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  failed: { label: "Failed", tone: "danger" },
};

/** The order of the Campaign status panel, and of sorting by status. */
export const SUMMARY_STATUS_ORDER: SummaryStatus[] = ["running", "scheduled", "completed", "draft", "cancelled", "failed"];

export interface SummaryEmailStats {
  /** Emails made for the campaign (one per person). */
  total: number;
  sent: number;
  queued: number;
  failed: number;
  /** Unsubscribed, paused or cancelled before sending. */
  skipped: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  complained: number;
  /** False before migration 0117: delivered / opened / clicked aren't recorded yet. */
  tracked: boolean;
}

export interface SummaryWaStats {
  total: number;
  pending: number;
  sent: number;
  delivered: number;
  read: number;
  replied: number;
  failed: number;
  skipped: number;
}

export interface SummaryCampaign {
  /** "email:<uuid>" or "whatsapp:<uuid>": unique across both lists. */
  key: string;
  id: string;
  channel: SummaryChannel;
  name: string;
  status: SummaryStatus;
  /** Captive Portal program the audience comes from (WiFi, Loyalty, Google Reviews), or null. */
  program: string | null;
  audience: string;
  /** 0 = everyone subscribed (the default target); otherwise how many tags / rules narrow it down. */
  conditions: number;
  /** When it started (or will start); null for drafts. */
  start: string | null;
  /** When it finished; null until then. */
  end: string | null;
  created: string;
  archived: boolean;
  /** Email: the template it was sent from, so it can be sent again. */
  templateId: string | null;
  /** WhatsApp: the message template's name. */
  templateName: string | null;
  error: string | null;
  email: SummaryEmailStats | null;
  wa: SummaryWaStats | null;
}

export interface CampaignSummaryData {
  campaigns: SummaryCampaign[];
  /** Migration 0118 is in: campaigns can be archived. */
  canArchive: boolean;
  /** WhatsApp campaigns are open in this app (lib/ai-marketing.ts), so their pages can be linked. */
  whatsappLive: boolean;
}

/** Opened (email) or read (WhatsApp) as a share of what arrived; null when nothing has arrived yet. */
export function engagementRate(c: SummaryCampaign): number | null {
  if (c.email) {
    const base = c.email.delivered || c.email.sent;
    return c.email.tracked && base > 0 ? c.email.opened / base : null;
  }
  if (c.wa) {
    const base = c.wa.delivered || c.wa.sent;
    return base > 0 ? c.wa.read / base : null;
  }
  return null;
}

/** Which Captive Portal program an audience's tags point to. */
export function programOf(tags: string[]): string | null {
  const t = tags.map((x) => x.toLowerCase());
  if (t.some((x) => x.includes("loyalty") || x.includes("member"))) return "Loyalty";
  if (t.some((x) => x.includes("review"))) return "Google Reviews";
  if (t.some((x) => x.includes("captive portal") || x.includes("wifi") || x.includes("wi-fi"))) return "WiFi";
  return null;
}

// ---------------------------------------------------------------------------
// One campaign's page: Overview / Audience / Billing.
// ---------------------------------------------------------------------------

export type PersonResult = "waiting" | "sent" | "delivered" | "opened" | "read" | "clicked" | "replied" | "bounced" | "spam" | "failed" | "skipped";

export const PERSON_RESULT: Record<PersonResult, { label: string; tone: string }> = {
  waiting: { label: "Waiting", tone: "neutral" },
  sent: { label: "Sent", tone: "info" },
  delivered: { label: "Delivered", tone: "info" },
  opened: { label: "Opened", tone: "success" },
  read: { label: "Read", tone: "success" },
  clicked: { label: "Clicked", tone: "success" },
  replied: { label: "Replied", tone: "success" },
  bounced: { label: "Bounced", tone: "danger" },
  spam: { label: "Spam report", tone: "danger" },
  failed: { label: "Failed", tone: "danger" },
  skipped: { label: "Skipped", tone: "warning" },
};

export interface DetailPerson {
  name: string | null;
  /** Email address or phone number. */
  contact: string;
  result: PersonResult;
  error: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  /** Opened (email) or read (WhatsApp). */
  seenAt: string | null;
  clickedAt: string | null;
}

export interface DetailCharge {
  at: string;
  credits: number;
  /** Recorded against this campaign; false = matched by the time it was sent (older sends). */
  exact: boolean;
}

export interface CampaignDetailData {
  campaign: SummaryCampaign;
  canArchive: boolean;
  whatsappLive: boolean;
  canEdit: boolean;
  /** Email subject, filled in for a sample customer. */
  subject: string | null;
  /** The email as people got it (a full HTML document). */
  previewHtml: string | null;
  /** The WhatsApp message as people got it. */
  waMessage: { headerType: WaHeaderType; header: string | null; headerMedia: string | null; body: string; footer: string | null; buttons: WaButton[] } | null;
  sender: { name: string; address: string | null; replyTo: string | null } | null;
  publishedBy: string | null;
  audienceTags: string[];
  excludedTags: string[];
  /** Hand-picked people, when the audience was chosen one by one. */
  chosen: number;
  /** Everyone who can get this channel (subscribed / opted in), and every contact saved. */
  reach: { reachable: number; database: number };
  people: DetailPerson[];
  /** More people than were loaded. */
  peopleCapped: boolean;
  billing: {
    charges: DetailCharge[];
    /** What sending a campaign costs right now (Admin → Access Control or the plan). */
    mode: "free" | "credits" | "off";
    costNow: number;
    balance: number;
    /** Marketing emails in this plan period (email only). */
    allowance: { used: number; limit: number | null } | null;
  };
}

/** One campaign's numbers in the same shape for both channels (seen = opened / read, acted = clicked / replied). */
export function numbersOf(c: SummaryCampaign) {
  if (c.email) {
    const e = c.email;
    return { total: e.total, sent: e.sent, delivered: e.tracked ? e.delivered : 0, seen: e.tracked ? e.opened : 0, acted: e.tracked ? e.clicked : 0, failed: e.failed + e.bounced, waiting: e.queued, tracked: e.tracked };
  }
  const w = c.wa ?? { total: 0, pending: 0, sent: 0, delivered: 0, read: 0, replied: 0, failed: 0, skipped: 0 };
  return { total: w.total, sent: w.sent, delivered: w.delivered, seen: w.read, acted: w.replied, failed: w.failed, waiting: w.pending, tracked: true };
}

/** Sent, seen and the seen rate over the last `days` days (campaigns that started in that time). */
export function recentNumbers(list: SummaryCampaign[], now: number, days = 30) {
  let sent = 0;
  let seen = 0;
  let base = 0;
  if (now) {
    for (const c of list) {
      if (!c.start) continue;
      const t = Date.parse(c.start);
      if (t < now - days * 86_400_000 || t > now) continue;
      const n = numbersOf(c);
      sent += n.sent;
      if (n.tracked) {
        seen += n.seen;
        base += n.delivered || n.sent;
      }
    }
  }
  return { sent, seen, rate: base > 0 ? seen / base : null };
}
