import { createClient } from "@/lib/supabase/server";

export interface MarketingCampaignRow {
  id: string;
  channel: "email" | "whatsapp";
  templateId: string | null;
  subject: string | null;
  body: string;
  segmentCategories: string[];
  segmentTiers: string[];
  recipientCount: number;
  status: string;
  createdAt: string;
}

export async function getMarketingCampaigns(brandId: string, channel: "email" | "whatsapp"): Promise<MarketingCampaignRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("marketing_campaigns")
    .select("id, channel, template_id, subject, body, segment_categories, segment_tiers, recipient_count, status, created_at")
    .eq("brand_id", brandId)
    .eq("channel", channel)
    .order("created_at", { ascending: false })
    .limit(20);

  return (data ?? []).map((c) => ({
    id: c.id,
    channel: c.channel,
    templateId: c.template_id,
    subject: c.subject,
    body: c.body,
    segmentCategories: c.segment_categories ?? [],
    segmentTiers: c.segment_tiers ?? [],
    recipientCount: c.recipient_count,
    status: c.status,
    createdAt: c.created_at,
  }));
}
