import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { currentWorkspaceRole } from "@/lib/workspace";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { AI_MARKETING_LIVE } from "@/lib/ai-marketing";
import { getStudioMessages } from "@/lib/content-studio/messages";
import { Icon } from "@/components/icons/Icon";
import { StudioMessages } from "@/components/content-studio/StudioMessages";

// AI Content Studio → Messaging → Messages: the brand's WhatsApp message templates (the
// same ones WhatsApp Campaigns uses), with tags, search, grid / list and WhatsApp's own
// template editor. `back`: shown one level below the campaigns list.
export async function TemplatesView({ back }: { back: boolean }) {
  const [profile, role, agency] = await Promise.all([getCurrentProfile(), currentWorkspaceRole(), isAgencyPortal()]);
  const brandName = profile.business_name || profile.full_name || "Your brand";
  const [data, campaigns] = await Promise.all([getStudioMessages(profile.id, brandName), AI_MARKETING_LIVE ? campaignCount(profile.id) : Promise.resolve(null)]);
  const at = (p: string) => (agency ? toAgencyPath(p) : p);
  const list = (
    <StudioMessages
      messages={data.messages}
      contacts={data.contacts}
      missing={data.missing}
      live={data.live}
      canEdit={role !== "viewer"}
      isDev={process.env.NODE_ENV !== "production"}
      businessName={data.businessName}
      campaignHref={AI_MARKETING_LIVE ? at("/brand/ai-studio/messaging/campaigns/new") : null}
      campaigns={campaigns}
    />
  );
  if (!back) return list;
  return (
    <div className="st-sub">
      <Link href={at("/brand/ai-studio/messaging")} className="st-sub-back">
        <Icon name="chevronLeft" size={15} />
        Campaigns
      </Link>
      {list}
    </div>
  );
}

/** The brand's WhatsApp campaigns; 0 when the table isn't there yet. */
async function campaignCount(brandId: string): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase.from("wa_campaigns").select("id", { count: "exact", head: true }).eq("brand_id", brandId);
  return count ?? 0;
}
