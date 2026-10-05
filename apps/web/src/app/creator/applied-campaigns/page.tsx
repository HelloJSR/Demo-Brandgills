import { redirect } from "next/navigation";

// Applications live in Find Collaborations (Applied tab); My Collaborations
// only lists signed agreements. Kept so old links still land somewhere useful.
export default function AppliedCampaignsRedirect() {
  redirect("/creator/campaigns");
}
