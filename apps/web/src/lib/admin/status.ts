// Status → badge tone maps shared by the admin list/detail pages.

export const CAMPAIGN_STATUSES = [
  "draft",
  "published",
  "applications_open",
  "paused",
  "creator_selection",
  "negotiation",
  "agreement_pending",
  "in_progress",
  "content_review",
  "completed",
  "cancelled",
  "archived",
] as const;

export const CAMPAIGN_STATUS_TONE: Record<string, string> = {
  draft: "neutral",
  published: "info",
  applications_open: "info",
  paused: "neutral",
  creator_selection: "gold",
  negotiation: "gold",
  agreement_pending: "warning",
  in_progress: "warning",
  content_review: "warning",
  completed: "success",
  cancelled: "danger",
  archived: "neutral",
};

export const COLLAB_STAGE_TONE: Record<string, string> = {
  invitation: "info",
  application: "info",
  negotiation: "gold",
  agreement: "warning",
  scheduling: "warning",
  escrow_funded: "gold",
  content_creation: "warning",
  content_submission: "warning",
  review: "warning",
  revision: "danger",
  approval: "success",
  payment: "success",
  completion: "success",
  rating: "success",
  declined: "neutral",
  cancelled: "danger",
};

export const AGREEMENT_STATUS_TONE: Record<string, string> = {
  draft: "neutral",
  pending_review: "warning",
  pending_signature: "warning",
  signed: "success",
  cancelled: "danger",
  expired: "neutral",
  rejected: "danger",
};

export const DELIVERABLE_STATUS_TONE: Record<string, string> = {
  pending: "neutral",
  submitted: "info",
  under_review: "warning",
  revision_requested: "danger",
  approved: "success",
  rejected: "danger",
};

export const APPLICATION_STATUS_TONE: Record<string, string> = {
  applied: "info",
  under_review: "warning",
  selected: "success",
  rejected: "danger",
  withdrawn: "neutral",
};

export const SUPPORT_STATUS_TONE: Record<string, string> = {
  open: "warning",
  in_progress: "info",
  resolved: "success",
  closed: "neutral",
};

export const SUPPORT_PRIORITY_TONE: Record<string, string> = {
  low: "neutral",
  normal: "info",
  high: "warning",
  urgent: "danger",
};
