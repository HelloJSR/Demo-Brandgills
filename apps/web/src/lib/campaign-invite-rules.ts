// The rules for inviting a creator to another campaign from the chat. Pure, so they can be tested.

/** Statuses a campaign can no longer take new creators in. */
export const CLOSED_CAMPAIGN_STATUSES = ["draft", "completed", "cancelled"];
const ENDED_STAGES = ["declined", "cancelled"];

export interface InviteCheck {
  campaign: { brand_id: string; status: string; archived_at: string | null; creator_slots: number } | null;
  brandId: string;
  creatorHidden: boolean;
  unlocked: boolean;
  /** This creator's deals on that campaign. */
  creatorStages: string[];
  applied: boolean;
  /** Every deal on that campaign. */
  campaignStages: string[];
}

/** Why the invite can't go out, or null when it can (plan limit and feature mode are checked after). */
export function inviteBlockReason(c: InviteCheck): string | null {
  if (!c.campaign || c.campaign.brand_id !== c.brandId) return "Campaign not found.";
  if (c.campaign.archived_at || CLOSED_CAMPAIGN_STATUSES.includes(c.campaign.status)) return "This campaign isn't open for new creators.";
  if (c.creatorHidden) return "This creator isn't available.";
  if (!c.unlocked) return "Unlock this creator first.";
  if (c.creatorStages.some((s) => !ENDED_STAGES.includes(s))) return "This creator is already part of that campaign.";
  if (c.applied) return "This creator already applied to that campaign. Review the application instead.";
  const taken = c.campaignStages.filter((s) => !ENDED_STAGES.includes(s)).length;
  if (taken >= Math.max(1, c.campaign.creator_slots)) return "Every creator slot in that campaign is already filled.";
  return null;
}

/** Campaign invites the brand sent itself: its campaign deals the creator didn't apply for. */
export function countBrandInvites(collabs: { campaign_id: string; creator_id: string }[], applied: { campaign_id: string; creator_id: string }[]): number {
  const appliedKey = new Set(applied.map((a) => `${a.campaign_id}:${a.creator_id}`));
  return collabs.filter((r) => !appliedKey.has(`${r.campaign_id}:${r.creator_id}`)).length;
}

/** Which of the brand's campaigns this creator can still be invited to. */
export function invitableCampaigns<T extends { id: string; status: string; archived_at: string | null }>(
  campaigns: T[],
  creatorCollabs: { campaign_id: string | null; stage: string }[],
  creatorApplications: { campaign_id: string }[],
): T[] {
  const taken = new Set([
    ...creatorCollabs.filter((c) => c.campaign_id && !ENDED_STAGES.includes(c.stage)).map((c) => c.campaign_id as string),
    ...creatorApplications.map((a) => a.campaign_id),
  ]);
  return campaigns.filter((c) => !c.archived_at && !CLOSED_CAMPAIGN_STATUSES.includes(c.status) && !taken.has(c.id));
}
