import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { Icon } from "@/components/icons/Icon";
import { createClient } from "@/lib/supabase/server";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { getWaAccount, getWaCampaigns, getWaContacts, getWaTemplates } from "@/lib/whatsapp/data";
import { whatsappConnected } from "@/lib/whatsapp/provider";
import { WaCampaignWizard, type WizardPreset } from "@/components/whatsapp/WaCampaignWizard";
import { WaActivate } from "@/components/whatsapp/WaActivate";

// Brand → AI Content Studio → Messaging → Campaigns → New: the campaign wizard
// (Details, Audience, Template, Schedule, Review).

const VIEW_LABEL: Record<string, string> = { all: "Everyone", pending: "Pending", sent: "Sent", delivered: "Delivered", read: "Read", replied: "Replied", clicked: "Clicked" };

/** A follow-up: the people in one view of another campaign's recipients list. */
async function followUpPreset(brandId: string, campaignId: string, view: string): Promise<WizardPreset | null> {
  const campaign = (await getWaCampaigns(brandId)).find((c) => c.id === campaignId);
  if (!campaign) return null;
  const supabase = await createClient();
  let query = supabase.from("wa_campaign_recipients").select("contact_id, phone").eq("campaign_id", campaignId).not("contact_id", "is", null).limit(20000);
  // A follow-up never goes to people whose message failed or was skipped.
  if (view === "replied") query = query.eq("replied", true).in("status", ["sent", "delivered", "read"]);
  else if (["pending", "sent", "delivered", "read"].includes(view)) query = query.eq("status", view);
  else query = query.in("status", ["pending", "sent", "delivered", "read"]);
  const { data } = await query;
  let rows = (data ?? []) as { contact_id: string; phone: string }[];
  if (view === "clicked") {
    const { data: clicks } = await supabase.from("wa_button_clicks").select("phone").eq("campaign_id", campaignId).limit(20000);
    const clicked = new Set(((clicks ?? []) as { phone: string | null }[]).map((c) => c.phone));
    rows = rows.filter((r) => clicked.has(r.phone));
  }
  return { label: `${VIEW_LABEL[view] ?? "Everyone"} — from ${campaign.name}`, contactIds: rows.map((r) => r.contact_id) };
}

export default async function StudioNewCampaignPage({ searchParams }: { searchParams: Promise<{ template?: string; from?: string; view?: string }> }) {
  const [profile, params, agency] = await Promise.all([getCurrentProfile(), searchParams, isAgencyPortal()]);
  const [account, contacts, templates, preset] = await Promise.all([
    getWaAccount(profile.id),
    getWaContacts(profile.id),
    getWaTemplates(profile.id),
    params.from ? followUpPreset(profile.id, params.from, params.view ?? "all") : Promise.resolve(null),
  ]);
  // WhatsApp isn't switched on yet: that comes first (one form, then the wizard opens here).
  const at = (p: string) => (agency ? toAgencyPath(p) : p);
  if (!account) {
    return (
      <div className="st-sub">
        <Link href={at("/brand/ai-studio/messaging")} className="st-sub-back">
          <Icon name="chevronLeft" size={15} />
          Campaigns
        </Link>
        <WaActivate defaultName={profile.business_name || profile.full_name || ""} live={whatsappConnected()} />
      </div>
    );
  }
  return (
    <WaCampaignWizard
      contacts={contacts}
      templates={templates.filter((t) => t.status === "approved")}
      presetTemplate={params.template ?? null}
      preset={preset}
      businessName={account.display_name}
      live={whatsappConnected()}
      base={at("/brand/ai-studio/messaging/campaigns")}
      contactsHref={at("/brand/ai-studio/messaging/contacts")}
      templatesHref={at("/brand/ai-studio/messaging/templates")}
    />
  );
}
