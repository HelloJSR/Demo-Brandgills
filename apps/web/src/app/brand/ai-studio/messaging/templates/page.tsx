import "../../../../whatsapp-suite.css";
import "../../../../content-studio-emails.css";
import { redirect } from "next/navigation";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { AI_MARKETING_LIVE } from "@/lib/ai-marketing";
import { TemplatesView } from "@/components/content-studio/StudioTemplatesView";

// Brand → AI Content Studio → Messaging → Messages: the WhatsApp message templates, one
// level below the campaigns list. While campaigns are closed they are the Messaging tab itself.
export default async function StudioTemplatesPage() {
  if (!AI_MARKETING_LIVE) {
    const agency = await isAgencyPortal();
    redirect(agency ? toAgencyPath("/brand/ai-studio/messaging") : "/brand/ai-studio/messaging");
  }
  return <TemplatesView back />;
}
