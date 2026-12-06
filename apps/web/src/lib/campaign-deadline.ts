// When a campaign stops taking applications: the brand closed it, or its
// "Applications close" date has passed. A date-only deadline (YYYY-MM-DD) stays
// open until the end of that day, India time. Used by the creator's campaign
// page, the apply page, the apply action and the Find Collaborations list, so
// a closed campaign never shows an Apply button and can't be applied to.

export const OPEN_CAMPAIGN_STATUSES = ["published", "applications_open"] as const;

export function deadlinePassed(deadline: string | null | undefined, now: Date = new Date()): boolean {
  if (!deadline) return false;
  const end = /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? new Date(`${deadline}T23:59:59+05:30`) : new Date(deadline);
  if (Number.isNaN(end.getTime())) return false;
  return now.getTime() > end.getTime();
}

export function applicationsClosed(campaign: { status?: string | null; application_deadline?: string | null }, now: Date = new Date()): boolean {
  if (campaign.status && !(OPEN_CAMPAIGN_STATUSES as readonly string[]).includes(campaign.status)) return true;
  return deadlinePassed(campaign.application_deadline, now);
}
