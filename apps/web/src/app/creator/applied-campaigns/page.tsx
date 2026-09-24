import { redirect } from "next/navigation";

// Applications now live in My Collaborations (Applied tab). Kept so old links
// and notifications still land in the right place.
export default function AppliedCampaignsRedirect() {
  redirect("/creator/collaborations?tab=applied");
}
