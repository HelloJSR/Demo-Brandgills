import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { displayName, getProfilesMap, isUuid } from "@/lib/admin/data";
import { commissionPctFor, getPlatformSettings, platformFeeFor } from "@/lib/platform-settings";
import type { CollabStage } from "@brandgills/shared";

export const ESCROW_HELD_STAGES = ["escrow_funded", "content_creation", "content_submission", "review", "revision", "approval"];
export const CLOSED_STAGES = ["cancelled", "declined", "payment", "completion", "rating"];

/** Shared loader for the per-collaboration admin form pages. */
export async function loadAdminCollab(id: string) {
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const [{ data }, { data: thread }, settings] = await Promise.all([
    supabase.from("collaborations").select("id, brand_id, creator_id, stage, amount, campaigns(title, campaign_type)").eq("id", id).maybeSingle(),
    supabase.from("chat_threads").select("id, locked").eq("collaboration_id", id).maybeSingle(),
    getPlatformSettings(),
  ]);
  if (!data) notFound();
  const c = data as unknown as {
    id: string;
    brand_id: string;
    creator_id: string;
    stage: CollabStage;
    amount: number | null;
    campaigns: { title: string; campaign_type: string } | null;
  };
  const people = await getProfilesMap([c.brand_id, c.creator_id]);
  const amount = Number(c.amount ?? 0);
  const pct = commissionPctFor(settings, c.campaigns?.campaign_type);
  return {
    c,
    thread,
    amount,
    pct,
    fee: platformFeeFor(amount, pct),
    escrowHeld: ESCROW_HELD_STAGES.includes(c.stage),
    closed: CLOSED_STAGES.includes(c.stage),
    back: `/admin/collaborations/${id}`,
    title: `${displayName(people.get(c.brand_id))} × ${displayName(people.get(c.creator_id))}`,
  };
}
