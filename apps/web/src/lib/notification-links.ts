/** Where a creator answers a brand's invitation: Find Collaborations → Requests. */
export const CREATOR_REQUESTS_LINK = "/creator/campaigns?tab=requests";

const INVITATION_TITLES = new Set(["New collaboration invitation", "New campaign invitation"]);

/** Invitations saved before Requests existed still point at My Collaborations, so they are corrected when read. */
export function notificationLink(title: string, link: string | null): string | null {
  return INVITATION_TITLES.has(title) ? CREATOR_REQUESTS_LINK : link;
}
