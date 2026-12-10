import { redirect } from "next/navigation";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";

// The campaigns list is the Messaging tab itself (AI Content Studio → Messaging).
export default async function StudioCampaignsPage() {
  const agency = await isAgencyPortal();
  redirect(agency ? toAgencyPath("/brand/ai-studio/messaging") : "/brand/ai-studio/messaging");
}
