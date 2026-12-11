import "../../../../../studio-campaigns.css";
import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { getCampaignDetail } from "@/lib/campaigns-summary/detail";
import { EmptyState } from "@/components/ui/EmptyState";
import { CampaignDetail, type DetailTab } from "@/components/content-studio/CampaignDetail";

// Brand → AI Content Studio → Messaging → one WhatsApp campaign, inside the Messaging tab:
// Overview (the message and how it did), Audience (who got it) and Billing (credits used).
const TABS: DetailTab[] = ["overview", "audience", "billing"];

export default async function StudioWaCampaignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const [profile, role, agency, { id }, { tab }] = await Promise.all([getCurrentProfile(), currentWorkspaceRole(), isAgencyPortal(), params, searchParams]);
  const basePath = agency ? toAgencyPath("/brand/ai-studio") : "/brand/ai-studio";
  const detail = await getCampaignDetail(profile, "whatsapp", id, role !== "viewer");
  if (!detail) {
    return (
      <EmptyState
        icon="send"
        title="Campaign not found"
        desc="It may have been deleted."
        action={
          <Link href={`${basePath}/messaging`} className="btn btn-gold">
            Back to Messaging
          </Link>
        }
      />
    );
  }
  return <CampaignDetail {...detail} basePath={basePath} creditsHref={agency ? toAgencyPath("/brand/credits") : "/brand/credits"} initialTab={TABS.find((t) => t === tab) ?? "overview"} />;
}
