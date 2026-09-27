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
import { BUSINESS_TYPE_LABEL, businessTypeOf } from "@brandgills/shared";

export default async function BrandLayout({ children }: { children: ReactNode }) {
  const profile = await requireRole("brand");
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

  const notifications: ShellNotification[] = (notifRows ?? []).map((n) => ({
    id: n.id,
    category: n.category,
    title: n.title,
    sub: n.sub,
    unread: n.unread,
    time: new Date(n.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
  }));

  const name = profile.business_name || profile.full_name || profile.username || "Brand";

  const navBadges = {
    chat: chatUnread,
    campaignApplications: pendingApplications,
    agreements: pendingSignatures,
    deliverables: deliverablesNeedingReview,
  };

  return (
    <AppShell
      role="brand"
      name={name}
      walletBalance={profile.wallet_balance ?? 0}
      country={profile.country}
      notifications={notifications}
      navBadges={navBadges}
      navLocks={navLocks}
      banners={extras.banners}
      idleTimeoutMinutes={extras.idleTimeoutMinutes}
      branding={extras.branding}
      roleLabel={BUSINESS_TYPE_LABEL[businessTypeOf(profile.metadata)]}
    >
      {children}
    </AppShell>
  );
}
