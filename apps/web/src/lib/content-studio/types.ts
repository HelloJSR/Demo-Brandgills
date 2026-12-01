import type { IconName } from "@/components/icons/Icon";

// AI Content Studio → Content Calendar. Shared by the server loader, the
// server actions and the calendar component.

export type CsChannel = "email" | "social" | "whatsapp" | "push" | "ads";
export type CsStatus = "draft" | "scheduled" | "sent" | "failed";
/** planner = a content_campaigns row; whatsapp / email = a real campaign in that suite. */
export type CsSource = "planner" | "whatsapp" | "email";

export interface CsItem {
  /** Unique across sources ("planner:…", "whatsapp:…", "email:…"). */
  key: string;
  id: string;
  source: CsSource;
  channel: CsChannel;
  name: string;
  brief: string | null;
  status: CsStatus;
  ready: boolean;
  /** ISO timestamp the campaign goes out (or went out). */
  start: string;
  /** Where "View" leads for suite campaigns; null for planner rows (they open in place). */
  href: string | null;
}

export const CS_CHANNELS: { id: CsChannel; label: string; icon: IconName; soon?: boolean }[] = [
  { id: "email", label: "Email", icon: "mail" },
  { id: "social", label: "Social Post", icon: "social" },
  { id: "whatsapp", label: "WhatsApp", icon: "chatDouble" },
  { id: "push", label: "Push Notification", icon: "bell" },
  { id: "ads", label: "Ads", icon: "ads", soon: true },
];

export const CS_STATUS_LABEL: Record<CsStatus, string> = { draft: "Draft", scheduled: "Scheduled", sent: "Sent", failed: "Failed" };

export const CS_SOURCE_LABEL: Record<CsSource, string> = { planner: "Content Calendar", whatsapp: "WhatsApp Campaigns", email: "Email Marketing" };

/** Input for creating or editing a planner campaign. */
export interface CsInput {
  channel: CsChannel;
  name: string;
  brief: string;
  status: CsStatus;
  ready: boolean;
  start: string;
}

export type CsResult = { item: CsItem } | { error: string };
