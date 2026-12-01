import type { ReactNode } from "react";
import { FeatureGate } from "@/components/access/FeatureGate";
import { StudioShell } from "@/components/content-studio/StudioShell";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { getStudioCounts } from "@/lib/content-studio/counts";
import "../../content-studio.css";
import "../../studio.css";

// AI Content Studio. Admin → Access Control decides whether it's free, needs a
// one-time credit unlock, or is turned off. Every page sits in the studio shell
// (hero, Content Calendar / Emails / Messaging tabs, Create menu, Ctrl+K search).
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <FeatureGate featureKey="brand.ai_studio">
      <Shell>{children}</Shell>
    </FeatureGate>
  );
}

async function Shell({ children }: { children: ReactNode }) {
  const [profile, role, agency] = await Promise.all([getCurrentProfile(), currentWorkspaceRole(), isAgencyPortal()]);
  const counts = await getStudioCounts(profile.id);
  return (
    <StudioShell basePath={agency ? toAgencyPath("/brand/ai-studio") : "/brand/ai-studio"} counts={counts} canCreate={role !== "viewer"}>
      {children}
    </StudioShell>
  );
}
