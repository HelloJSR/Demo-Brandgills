// Display labels for support tickets — shared by the ticket form (client)
// and the ticket list / detail pages (server).

export const SUPPORT_CATEGORY_LABEL: Record<string, string> = {
  account: "Account & login",
  payment: "Payments & wallet",
  campaign: "Campaigns",
  collaboration: "Collaborations",
  dispute: "Dispute with a brand/creator",
  technical: "Technical problem",
  feedback: "Feedback / suggestion",
  other: "Something else",
};

export const SUPPORT_PRIORITY_LABEL: Record<string, string> = {
  low: "Low priority",
  normal: "Normal priority",
  high: "High priority",
  urgent: "Urgent",
};

/** Short, human-friendly ticket reference, e.g. "TKT-1A2B3C". */
export function ticketRef(id: string): string {
  return `TKT-${id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}
