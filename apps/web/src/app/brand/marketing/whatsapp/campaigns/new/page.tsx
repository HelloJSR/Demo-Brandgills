import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { getWaAccount, getWaCampaigns, getWaContacts, getWaTemplates } from "@/lib/whatsapp/data";
import { whatsappConnected } from "@/lib/whatsapp/provider";
import { WaCampaignWizard, type WizardPreset } from "@/components/whatsapp/WaCampaignWizard";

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

export default async function NewWhatsAppCampaignPage({ searchParams }: { searchParams: Promise<{ template?: string; from?: string; view?: string }> }) {
  const [profile, params] = await Promise.all([getCurrentProfile(), searchParams]);
  const [account, contacts, templates, preset] = await Promise.all([
    getWaAccount(profile.id),
    getWaContacts(profile.id),
    getWaTemplates(profile.id),
    params.from ? followUpPreset(profile.id, params.from, params.view ?? "all") : Promise.resolve(null),
  ]);
  // The layout shows the activation screen instead when there is no account yet.
  if (!account) return null;
  return (
    <WaCampaignWizard
      contacts={contacts}
      templates={templates.filter((t) => t.status === "approved")}
      presetTemplate={params.template ?? null}
      preset={preset}
      businessName={account.display_name}
      live={whatsappConnected()}
    />
  );
}
