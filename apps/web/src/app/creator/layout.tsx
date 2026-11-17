import type { ReactNode } from "react";
import { notificationLink } from "@/lib/notification-links";
import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { AppShell, type ShellNotification } from "@/components/shell/AppShell";
import { getUnreadChatCount } from "@/lib/chat-data";
import { getPendingSignatureCount } from "@/lib/agreement-data";
import { getDeliverablesActionCount } from "@/lib/deliverables-data";
import { getShellExtras } from "@/lib/shell-extras";
import { navFeatureLocks } from "@/lib/features";
import { creatorGateApplies, type GateStatus } from "@/lib/creator-gate";
import { creatorNeedsMembership } from "@/lib/brand-membership";
import { WatchHowMount } from "@/components/learn/LearnServer";
import { getTutorialSettings } from "@/lib/tutorials";
import { getPlatformSettings } from "@/lib/platform-settings";
import { referForCreator } from "@/lib/creator-refer";

export default async function CreatorLayout({ children }: { children: ReactNode }) {
  const profile = await requireRole("creator");
  const supabase = await createClient();

  const [{ data: notifRows }, { data: creatorProfile }, chatUnread, pendingSignatures, deliverablesNeedingRevision, extras, navLocks, { count: pendingInvites }] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, category, title, sub, unread, created_at")
      .eq("profile_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase.from("creator_profiles").select("avatar_url, verification_status, verified").eq("profile_id", profile.id).maybeSingle(),
    getUnreadChatCount(profile.id, "creator"),
    getPendingSignatureCount(profile.id, "creator"),
    getDeliverablesActionCount(profile.id, "creator"),
    getShellExtras(),
    navFeatureLocks(profile.id, "creator"),
    supabase.from("collaborations").select("id", { count: "exact", head: true }).eq("creator_id", profile.id).eq("stage", "invitation"),
  ]);

  const notifications: ShellNotification[] = (notifRows ?? []).map((n) => ({
    id: n.id,
    category: n.category,
    title: n.title,
    sub: n.sub,
    unread: n.unread,
    // Only an invitation has its own place; the rest open their category's page.
    link: notificationLink(n.title, null),
    time: new Date(n.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
  }));

  const name = profile.full_name || profile.username || "Creator";

  // A new creator who isn't verified yet only gets the Verification section.
  const verification = creatorProfile?.verification_status ?? "unverified";
  const verificationGate: GateStatus | null = creatorGateApplies(profile.created_at) && verification !== "verified" ? (verification as GateStatus) : null;

  const navBadges = {
    chat: chatUnread,
    agreements: pendingSignatures,
    deliverables: deliverablesNeedingRevision,
    // A waiting invitation is answered under Find Collaborations → Requests.
    campaigns: pendingInvites ?? 0,
  };

  return (
    <AppShell
      role="creator"
      name={name}
      avatarUrl={creatorProfile?.avatar_url ?? null}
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
      navLocks={{
        ...navLocks,
        ...((await getTutorialSettings()).panels.creator.learn ? {} : { "/creator/learn": "off" as const }),
        // Admin → Platform Settings → Refer & Earn can hide the tab.
        ...(referForCreator((await getPlatformSettings()).creator_refer, { country: profile.country ?? null, verified: !!creatorProfile?.verified }) ? {} : { "/creator/refer-earn": "off" as const }),
      }}
      verificationGate={verificationGate}
      membershipGate={creatorNeedsMembership(profile)}
      banners={extras.banners}
      idleTimeoutMinutes={extras.idleTimeoutMinutes}
      branding={extras.branding}
      help={<WatchHowMount profile={profile} />}
    >
      {children}
    </AppShell>
  );
}
