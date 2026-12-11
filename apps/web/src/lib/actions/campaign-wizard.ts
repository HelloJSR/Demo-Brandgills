"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { isStudioDemo } from "@/lib/demo/guard";
import { AI_MARKETING_LIVE } from "@/lib/ai-marketing";
import { saveEmailCampaign } from "@/lib/actions/email-suite";
import { createWaCampaign } from "@/lib/actions/whatsapp";
import type { WizardAudience, WizardLaunchInput, WizardLaunchResult } from "@/lib/content-studio/campaign-wizard-types";

// AI Content Studio → New campaign → Send now / Schedule. The campaign becomes an Email
// Marketing campaign or a WhatsApp campaign, exactly as if it was made on those pages
// (same checks, limits and credits), and shows in that channel's campaign list.

/** The most people an email campaign can name one by one (larger tag audiences are sent by tag). */
const EMAIL_IDS_MAX = 5000;
const UUID = /^[0-9a-f-]{36}$/i;

const cleanList = (v: unknown, max: number) => (Array.isArray(v) ? [...new Set(v.map((x) => String(x).trim()).filter(Boolean))].slice(0, max) : []);

function audienceLabel(a: WizardAudience, people: number): string {
  const base = a.mode === "all" ? "All customers" : a.mode === "tags" ? `Tagged ${a.tags.join(", ")}` : `${people.toLocaleString("en-IN")} picked by hand`;
  return (a.mode !== "people" && a.exclude.length ? `${base}, except ${a.exclude.join(", ")}` : base).slice(0, 200);
}

export async function launchWizardCampaign(input: WizardLaunchInput): Promise<WizardLaunchResult> {
  if (await isStudioDemo()) return { error: "Sending is turned off in the demo." };
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "Campaigns are for brand accounts." };
  if ((await currentWorkspaceRole()) === "viewer") return { error: "Your role can't send campaigns. Ask a workspace admin for editor access." };

  const name = String(input?.name ?? "").trim().slice(0, 90);
  if (name.length < 2) return { error: "Give the campaign a name." };
  const templateId = String(input?.templateId ?? "");
  if (!UUID.test(templateId)) return { error: "Choose a template." };
  const mode = input?.audience?.mode === "tags" || input?.audience?.mode === "people" ? input.audience.mode : "all";
  const audience: WizardAudience = {
    mode,
    tags: cleanList(input?.audience?.tags, 50),
    exclude: mode === "people" ? [] : cleanList(input?.audience?.exclude, 50),
    picked: [],
  };
  if (mode === "tags" && !audience.tags.length) return { error: "Choose at least one tag." };
  const ids = cleanList(input?.ids, 20000).filter((x) => UUID.test(x));
  if (!ids.length) return { error: "Nobody in this audience can get this channel." };
  const scheduledAt = input?.scheduledAt ? String(input.scheduledAt) : null;

  if (input?.channel === "email") {
    const supabase = await createClient();
    const { data: t } = await supabase.from("email_templates").select("id, subject, body").eq("id", templateId).eq("brand_id", profile.id).maybeSingle();
    if (!t) return { error: "That template no longer exists." };
    // Everyone subscribed is sent as "all"; a large tag audience by its tags; otherwise the exact people.
    let emailAudience;
    if (mode === "all") emailAudience = { all: true, exclude: audience.exclude };
    else if (ids.length <= EMAIL_IDS_MAX) emailAudience = { all: false, ids };
    else if (mode === "tags") emailAudience = { all: false, tags: audience.tags, exclude: audience.exclude };
    else return { error: `Pick at most ${EMAIL_IDS_MAX.toLocaleString("en-IN")} people by hand, or choose customers by tag.` };
    const res = await saveEmailCampaign({
      name,
      subject: String(t.subject),
      body: String(t.body),
      templateId: String(t.id),
      audience: emailAudience,
      send: true,
      scheduledAt,
    });
    if (!res || res.error) return { error: res?.error ?? "Couldn't send the campaign." };
    return { id: String(res.id ?? ""), success: res.success ?? (scheduledAt ? "Campaign scheduled." : "Campaign is on its way.") };
  }

  if (input?.channel === "whatsapp") {
    if (!AI_MARKETING_LIVE) return { error: "WhatsApp campaigns are coming soon." };
    const res = await createWaCampaign({
      name,
      description: "",
      contactIds: ids,
      audienceLabel: audienceLabel(audience, ids.length),
      template: {
        templateId,
        variables: input.wa?.variables ?? {},
        headerValue: String(input.wa?.headerValue ?? ""),
        buttonValues: Array.isArray(input.wa?.buttonValues) ? input.wa.buttonValues.map((v) => String(v ?? "")) : [],
      },
      templateB: null,
      sendMode: scheduledAt ? "scheduled" : "now",
      scheduledAt,
      frequencyCapHours: 0,
      timezone: String(input.timezone || "Asia/Kolkata").slice(0, 60),
    });
    if (res.error || !res.id) return { error: res.error ?? "Could not create the campaign." };
    return { id: res.id, success: res.success ?? "Campaign created." };
  }

  return { error: "Choose Email or WhatsApp." };
}
