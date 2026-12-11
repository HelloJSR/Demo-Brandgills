// Shared (server + browser) types and helpers of the Email Marketing suite.

export interface EmailSettings {
  brand_id: string;
  sender_name: string;
  reply_to: string | null;
  signature: string | null;
  footer: string | null;
  paused: boolean;
  created_at: string;
}

export type EmailContactSource = "manual" | "import" | "creator" | "unsubscribe" | "captive_portal";

export interface EmailContact {
  id: string;
  name: string | null;
  email: string;
  tags: string[];
  subscribed: boolean;
  unsubscribed_at: string | null;
  source: EmailContactSource;
  created_at: string;
  addedBy: string | null;
}

export interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  body: string;
  created_at: string;
  updated_at: string;
}

export type EmailCampaignStatus = "draft" | "scheduled" | "queued" | "sent" | "failed" | "cancelled";

/**
 * `all` mails every subscribed contact; `tags` only those with at least one of the tags;
 * `ids` exactly these contacts. `exclude` then leaves out anyone carrying one of those tags.
 */
export interface EmailAudience {
  all?: boolean;
  tags?: string[];
  ids?: string[];
  exclude?: string[];
}

export interface EmailCampaign {
  id: string;
  name: string;
  subject: string;
  body: string;
  template_id: string | null;
  audience: EmailAudience;
  status: EmailCampaignStatus;
  /** When a scheduled campaign goes out (migration 0119). */
  scheduled_at?: string | null;
  sent_at: string | null;
  total: number;
  sent_count: number;
  failed_count: number;
  created_at: string;
  createdByName: string | null;
}

export type EmailTrigger = "contact_added" | "tag_added";

export interface EmailAutomation {
  id: string;
  name: string;
  trigger: EmailTrigger;
  tag: string | null;
  subject: string;
  body: string;
  active: boolean;
  sent_count: number;
  created_at: string;
}

export type EmailMessageStatus = "queued" | "sent" | "failed" | "skipped" | "received";

export interface EmailMessage {
  id: string;
  contact_id: string | null;
  campaign_id: string | null;
  automation_id: string | null;
  direction: "in" | "out";
  kind: "campaign" | "automation" | "direct";
  to_email: string;
  to_name: string | null;
  subject: string;
  body: string;
  status: EmailMessageStatus;
  error: string | null;
  created_at: string;
}

export const EMAIL_PLACEHOLDERS = [
  { token: "{{first_name}}", label: "First name" },
  { token: "{{name}}", label: "Full name" },
  { token: "{{brand_name}}", label: "Your brand" },
] as const;

export interface FillVars {
  name: string | null | undefined;
  brandName: string;
}

/** Fills {{first_name}}, {{name}} and {{brand_name}} (and the older {{creator_name}}). */
export function fillEmail(text: string, v: FillVars): string {
  const full = (v.name ?? "").trim();
  const first = full.split(/\s+/)[0] || "there";
  const name = full || "there";
  return text
    .replaceAll("{{first_name}}", first)
    .replaceAll("{{name}}", name)
    .replaceAll("{{creator_name}}", name)
    .replaceAll("{{brand_name}}", v.brandName)
    // Single-brace placeholders, as some templates write them.
    .replaceAll("{first_name}", first)
    .replaceAll("{name}", name)
    .replaceAll("{brand_name}", v.brandName);
}

export const normalizeEmail = (raw: string) => raw.trim().toLowerCase();
export const isValidEmail = (raw: string) => raw.length <= 200 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(raw);

export function audienceLabel(a: EmailAudience): string {
  const base = a.ids?.length ? `${a.ids.length} chosen ${a.ids.length === 1 ? "person" : "people"}` : a.tags?.length ? `Tagged ${a.tags.join(", ")}` : "All subscribers";
  return a.exclude?.length ? `${base}, except ${a.exclude.join(", ")}` : base;
}

export const CAMPAIGN_STATUS: Record<EmailCampaignStatus, { label: string; tone: string }> = {
  draft: { label: "Draft", tone: "neutral" },
  scheduled: { label: "Scheduled", tone: "info" },
  queued: { label: "Queued", tone: "warning" },
  sent: { label: "Sent", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export const CAMPAIGN_STATUS_TABS: { key: EmailCampaignStatus | ""; label: string }[] = [
  { key: "", label: "All" },
  { key: "draft", label: "Draft" },
  { key: "scheduled", label: "Scheduled" },
  { key: "queued", label: "Queued" },
  { key: "sent", label: "Sent" },
  { key: "failed", label: "Failed" },
  { key: "cancelled", label: "Cancelled" },
];

export const MESSAGE_STATUS: Record<EmailMessageStatus, { label: string; tone: string }> = {
  queued: { label: "Queued", tone: "warning" },
  sent: { label: "Sent", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  skipped: { label: "Skipped", tone: "neutral" },
  received: { label: "Received", tone: "info" },
};

/** Starter messages for the template editor and the new-campaign form. */
export const EMAIL_SAMPLES: { name: string; hint: string; subject: string; body: string }[] = [
  {
    name: "Welcome email",
    hint: "Greet a new subscriber",
    subject: "Welcome to {{brand_name}}, {{first_name}}!",
    body: "Hi {{first_name}},\n\nThanks for joining {{brand_name}}. We will share new arrivals, offers and the occasional story, never more than we need to.\n\nReply to this email any time: a real person reads it.",
  },
  {
    name: "Product launch",
    hint: "Announce something new",
    subject: "Meet our newest arrival",
    body: "Hi {{first_name}},\n\nWe have just launched something we think you will love. Be among the first to try it, with launch-week pricing for subscribers.\n\nTake a look and tell us what you think.",
  },
  {
    name: "Festive offer",
    hint: "Seasonal discount",
    subject: "{{first_name}}, our festive sale is live",
    body: "Hi {{first_name}},\n\nOur festive sale is on until Sunday, with up to 30% off. Pick your favourites before they are gone.\n\nHappy celebrations from all of us at {{brand_name}}.",
  },
  {
    name: "Win-back",
    hint: "Re-engage quiet customers",
    subject: "We miss you, {{first_name}}. Here is 15% off",
    body: "Hi {{first_name}},\n\nIt has been a while. Come back and enjoy 15% off your next order, valid for the next 7 days.\n\nWe would love to see you again.",
  },
];
