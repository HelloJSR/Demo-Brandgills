import type { ReactNode } from "react";
import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { AppShell, type ShellNotification } from "@/components/shell/AppShell";
import { getUnreadChatCount } from "@/lib/chat-data";
import { getPendingApplicationsCount } from "@/lib/application-data";
import { getPendingSignatureCount } from "@/lib/agreement-data";
import { getDeliverablesActionCount } from "@/lib/deliverables-data";
import { getShellExtras } from "@/lib/shell-extras";
import { navFeatureLocks } from "@/lib/features";
import { BUSINESS_TYPE_LABEL, businessTypeOf, WORKSPACE_ROLE_META, workspaceRoleAtLeast } from "@brandgills/shared";
import { canManageClients, getActor, listWorkspaces } from "@/lib/workspace";
import { missingRequired, requirementsFor, uploadedDocs } from "@/lib/verification";
import type { GateStatus } from "@/lib/creator-gate";
import { brandNeedsMembership } from "@/lib/brand-membership";
import { isAgencyPortal, orgLabel } from "@/lib/portal";
import { WatchHowMount } from "@/components/learn/LearnServer";
import { getTutorialSettings, panelOf } from "@/lib/tutorials";

export default async function BrandLayout({ children }: { children: ReactNode }) {
  const profile = await requireRole("brand");
  // Team members / agencies work in this workspace as someone else (migration 0051).
  const actor = await getActor();
  const role = actor?.role ?? "owner";
  const supabase = await createClient();

  const [{ data: notifRows }, chatUnread, pendingApplications, pendingSignatures, deliverablesNeedingReview, extras, navLocks] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, category, title, sub, unread, created_at")
      .eq("profile_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(6),
    getUnreadChatCount(profile.id, "brand"),
    getPendingApplicationsCount(profile.id),
    getPendingSignatureCount(profile.id, "brand"),
    getDeliverablesActionCount(profile.id, "brand"),
    getShellExtras(),
    navFeatureLocks(profile.id, "brand"),
  ]);
  const workspaces = await listWorkspaces(actor?.id ?? profile.id).catch(() => []);
  const locks = { ...navLocks };
  if (!workspaceRoleAtLeast(role, "admin")) {
    locks["/brand/team"] = "off";
    locks["/brand/wallet"] = "off";
    locks["/brand/payments"] = "off";
  }
  // Client brands are run from the agency's own workspace.
  const agencyHome = !actor && canManageClients(profile);
  if (!agencyHome) locks["/brand/clients"] = "off";
  // Admin → Tutorials → Settings can switch the Learn page off for brands or agencies.
  const tutorials = await getTutorialSettings();
  if (!tutorials.panels[panelOf(profile) ?? "brand"].learn) locks["/brand/learn"] = "off";

  const notifications: ShellNotification[] = (notifRows ?? []).map((n) => ({
    id: n.id,
    category: n.category,
    title: n.title,
    sub: n.sub,
    unread: n.unread,
    time: new Date(n.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
  }));

  const org = orgLabel(profile);
  const name = profile.business_name || profile.full_name || profile.username || org;
  // Agency Portal: this Brand Portal page is being served at /agency/….
  const agencyPortal = await isAgencyPortal();

  // No membership plan yet: only the general sections open.
  const membershipGate = profile.status === "active" && brandNeedsMembership(profile);

  // A brand waiting for approval only gets the Verification section.
  let verificationGate: GateStatus | null = null;
  if (profile.status === "pending_approval") {
    const [reqs, docs] = await Promise.all([requirementsFor("brand", profile.country), uploadedDocs(profile.id, "brand")]);
    verificationGate = profile.status_reason ? "rejected" : missingRequired(reqs, docs).length ? "unverified" : "pending";
  }

  const navBadges = {
    chat: chatUnread,
    campaignApplications: pendingApplications,
    agreements: pendingSignatures,
    deliverables: deliverablesNeedingReview,
  };

  return (
    <AppShell
      role="brand"
      name={actor ? actor.name : name}
      walletBalance={profile.wallet_balance ?? 0}
      credits={profile.credits ?? 0}
      balanceProfileId={profile.id}
      plan={
        profile.membership_plan && profile.membership_expires_at && new Date(profile.membership_expires_at).getTime() > Date.now()
          ? { name: profile.membership_plan, daysLeft: Math.max(0, Math.ceil((new Date(profile.membership_expires_at).getTime() - Date.now()) / 86_400_000)) }
          : null
      }
      country={profile.country}
      notifications={notifications}
      navBadges={navBadges}
      navLocks={locks}
      verificationGate={verificationGate}
      membershipGate={membershipGate}
      banners={extras.banners}
      idleTimeoutMinutes={extras.idleTimeoutMinutes}
      branding={extras.branding}
      roleLabel={actor ? `${WORKSPACE_ROLE_META[role].label} · ${name}` : BUSINESS_TYPE_LABEL[businessTypeOf(profile.metadata)]}
      workspace={{ currentId: profile.id, options: workspaces, canAddClient: agencyHome }}
      pathBase={agencyPortal ? "agency" : undefined}
      navLabels={org === "Agency" ? { brandProfile: "Agency Profile" } : undefined}
      help={<WatchHowMount profile={profile} />}
    >
      {children}
    </AppShell>
  );
}
