import type { WaCampaignStatus, WaConversationStatus, WaRecipientStatus, WaTemplateStatus } from "@/lib/whatsapp/types";

export const CAMPAIGN_STATUS: Record<WaCampaignStatus, { label: string; tone: string }> = {
  draft: { label: "Draft", tone: "neutral" },
  scheduled: { label: "Scheduled", tone: "info" },
  sending: { label: "Running", tone: "warning" },
  sent: { label: "Completed", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export const CAMPAIGN_STATUS_TABS: { key: WaCampaignStatus | ""; label: string }[] = [
  { key: "", label: "All" },
  { key: "draft", label: "Draft" },
  { key: "scheduled", label: "Scheduled" },
  { key: "sending", label: "Running" },
  { key: "sent", label: "Completed" },
  { key: "failed", label: "Failed" },
  { key: "cancelled", label: "Cancelled" },
];

export const TEMPLATE_STATUS: Record<WaTemplateStatus, { label: string; tone: string }> = {
  approved: { label: "Approved", tone: "success" },
  pending: { label: "Pending Review", tone: "warning" },
  rejected: { label: "Rejected", tone: "danger" },
};

export const RECIPIENT_STATUS: Record<WaRecipientStatus, { label: string; tone: string }> = {
  pending: { label: "Pending", tone: "neutral" },
  sent: { label: "Sent", tone: "info" },
  delivered: { label: "Delivered", tone: "success" },
  read: { label: "Read", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  skipped: { label: "Skipped", tone: "warning" },
};

export const CONVERSATION_STATUS: Record<WaConversationStatus, { label: string; tone: string }> = {
  open: { label: "Open", tone: "success" },
  pending: { label: "Pending", tone: "warning" },
  resolved: { label: "Resolved", tone: "neutral" },
};

/** "11:07 pm" — built by hand so it never includes seconds. */
export function fmtTime(iso: string): string {
  const d = new Date(iso);
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** "2 Oct 2026, 10:15 am" */
export function fmtWhen(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}, ${fmtTime(iso)}`;
}

/** "42%" or "—" when there is nothing to divide by. */
export const rate = (n: number, of: number) => (of > 0 ? `${Math.round((n / of) * 100)}%` : "—");
