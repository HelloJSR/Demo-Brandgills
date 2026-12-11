"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { isStudioDemo } from "@/lib/demo/guard";
import { cancelEmailCampaign, deleteEmailCampaign } from "@/lib/actions/email-suite";
import { cancelWaCampaign, deleteWaCampaign, resendWaCampaign } from "@/lib/actions/whatsapp";
import { getCampaignDetail } from "@/lib/campaigns-summary/detail";
import type { DetailPerson, SummaryChannel } from "@/lib/campaigns-summary/types";

// AI Content Studio → Emails / Messaging campaigns: archive / restore, stop, resend to the
// people it failed for, delete a draft, and the per-person report (CSV) for email and WhatsApp.

export type SummaryActionState = { error?: string; success?: string };

const TABLE: Record<SummaryChannel, string> = { email: "email_campaigns", whatsapp: "wa_campaigns" };
const channelOf = (v: unknown): SummaryChannel | null => (v === "email" || v === "whatsapp" ? v : null);
const isId = (v: unknown) => /^[0-9a-f-]{36}$/i.test(String(v));

/** Emails and Messaging (and their campaign pages) show fresh numbers after a change. */
function refresh() {
  revalidatePath("/brand/ai-studio", "layout");
  revalidatePath("/agency/ai-studio", "layout");
}

async function writer() {
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Campaigns are for brand accounts." as const };
  if ((await currentWorkspaceRole()) === "viewer") return { error: "Your role can view campaigns but not change them. Ask a workspace admin for editor access." as const };
  return { profile, supabase: await createClient() };
}

/** Hides a campaign from the Active list (or brings it back). Nothing is deleted. */
export async function setCampaignArchived(channel: SummaryChannel, id: string, archived: boolean): Promise<SummaryActionState> {
  if (await isStudioDemo()) return { error: "Changes are turned off in the demo." };
  const ch = channelOf(channel);
  if (!ch) return { error: "Unknown campaign type." };
  const w = await writer();
  if ("error" in w) return { error: w.error };
  const { data: row, error: readError } = await w.supabase.from(TABLE[ch]).select("id, status").eq("id", String(id)).eq("brand_id", w.profile.id).maybeSingle();
  if (readError) return { error: readError.message.includes("archived_at") ? "Archiving needs the database update (migration 0118) first." : "Couldn't find that campaign." };
  if (!row) return { error: "Campaign not found." };
  if (archived && ["queued", "sending", "scheduled"].includes(String(row.status))) return { error: "Stop the campaign before archiving it." };
  const { error } = await w.supabase.from(TABLE[ch]).update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", row.id).eq("brand_id", w.profile.id);
  if (error) return { error: error.message.includes("archived_at") ? "Archiving needs the database update (migration 0118) first." : "Couldn't save. Please try again." };
  refresh();
  return { success: archived ? "Archived" : "Restored to Active" };
}

/** Stops a running campaign or cancels a scheduled one. Messages already sent stay sent. */
export async function stopCampaign(channel: SummaryChannel, id: string): Promise<SummaryActionState> {
  if (await isStudioDemo()) return { error: "Changes are turned off in the demo." };
  const ch = channelOf(channel);
  if (!ch) return { error: "Unknown campaign type." };
  const res = ch === "email" ? await cancelEmailCampaign(String(id)) : await cancelWaCampaign(String(id));
  if (res?.error) return { error: res.error };
  refresh();
  return { success: res?.success ?? "Campaign stopped." };
}

/** Deletes a campaign that never went out (a draft). Sent campaigns are archived instead. */
export async function deleteDraftCampaign(channel: SummaryChannel, id: string): Promise<SummaryActionState> {
  if (await isStudioDemo()) return { error: "Changes are turned off in the demo." };
  const ch = channelOf(channel);
  if (!ch || !isId(id)) return { error: "Unknown campaign." };
  const w = await writer();
  if ("error" in w) return { error: w.error };
  const { data: row } = await w.supabase.from(TABLE[ch]).select("id, status").eq("id", String(id)).eq("brand_id", w.profile.id).maybeSingle();
  if (!row) return { error: "Campaign not found." };
  if (row.status !== "draft") return { error: "Only a draft can be deleted. Archive a sent campaign instead." };
  const res = ch === "email" ? await deleteEmailCampaign(String(id)) : await deleteWaCampaign(String(id));
  if (res?.error) return { error: res.error };
  refresh();
  return { success: "Draft deleted" };
}

/** WhatsApp: sends again, inside the same campaign, to every number it failed for. */
export async function resendFailedCampaign(id: string): Promise<SummaryActionState> {
  if (await isStudioDemo()) return { error: "Changes are turned off in the demo." };
  if (!isId(id)) return { error: "Unknown campaign." };
  const w = await writer();
  if ("error" in w) return { error: w.error };
  const ids: string[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await w.supabase
      .from("wa_campaign_recipients")
      .select("id")
      .eq("campaign_id", String(id))
      .eq("brand_id", w.profile.id)
      .eq("status", "failed")
      .range(from, from + 999);
    if (error) return { error: "Couldn't read the people it failed for." };
    ids.push(...(data ?? []).map((r) => String(r.id)));
    if ((data?.length ?? 0) < 1000) break;
  }
  if (!ids.length) return { error: "Nobody to resend to: it didn't fail for anyone." };
  const res = await resendWaCampaign(String(id), ids);
  if (res?.error) return { error: res.error };
  refresh();
  return { success: res?.success ?? "Resending" };
}

/** Everyone a campaign went to, with what happened, for "Download report". */
export async function getCampaignReport(channel: SummaryChannel, id: string): Promise<{ error?: string; name?: string; people?: DetailPerson[] }> {
  const ch = channelOf(channel);
  if (!ch || !isId(id)) return { error: "Unknown campaign." };
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Campaigns are for brand accounts." };
  const detail = await getCampaignDetail(profile, ch, String(id), false);
  if (!detail) return { error: "Campaign not found." };
  return { name: detail.campaign.name, people: detail.people };
}
