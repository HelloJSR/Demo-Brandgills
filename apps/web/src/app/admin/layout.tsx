import type { ReactNode } from "react";
import { requireRole } from "@/lib/auth/require-role";
import { AppShell, type ShellNotification } from "@/components/shell/AppShell";
import { getAdminPendingCounts } from "@/lib/admin/data";
import { getPlatformSettings } from "@/lib/platform-settings";
import { integrationSummary } from "@/lib/admin/integrations";
import { brandingOf } from "@/lib/shell-extras";
import { getAdminLocation } from "@/lib/admin/location";
import { AdminLocationFilter } from "@/components/admin/AdminLocationFilter";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const profile = await requireRole("admin");
  const [pending, settings, location] = await Promise.all([getAdminPendingCounts(), getPlatformSettings(), getAdminLocation()]);

  // The admin bell surfaces the work queues that need attention rather than
  // per-user notification rows — each links straight to its queue.
  const today = new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
  const notifications: ShellNotification[] = [
    { key: "approvals", count: pending.approvals, title: "accounts awaiting approval", sub: "Brands & agencies waiting for business verification." },
    { key: "verifications", count: pending.verifications, title: "creator verifications pending", sub: "License submissions for the Verified badge." },
    { key: "withdrawals", count: pending.withdrawals, title: "payout requests pending", sub: "Creators waiting on a withdrawal." },
    { key: "support", count: pending.openTickets, title: "open support tickets", sub: "Users waiting on a reply from the support desk." },
    { key: "onsite", count: pending.onsiteReviews, title: "on-site sales to review", sub: "Sales members reported on-site sales: check each invoice, then approve or reject.", link: "/admin/sales/referrals?src=onsite&status=pending" },
  ]
    .filter((q) => q.count > 0)
    .map((q) => ({ id: q.key, category: q.key === "onsite" ? "payment" : q.key, title: `${q.count} ${q.title}`, sub: q.sub, unread: true, time: today, link: "link" in q ? q.link : null }));

  const navBadges = {
    approvals: pending.approvals,
    verifications: pending.verifications,
    withdrawals: pending.withdrawals,
    support: pending.openTickets,
    sales: pending.onsiteReviews,
  };

  const name = profile.full_name || profile.username || "Administrator";

  return (
    <AppShell
      role="admin"
      name={name}
      walletBalance={0}
      notifications={notifications}
      navBadges={navBadges}
      idleTimeoutMinutes={settings.general.session_timeout_minutes}
      branding={brandingOf(settings)}
      adminRole={profile.admin_role ?? null}
      systemStatus={integrationSummary()}
      topbarExtra={<AdminLocationFilter initial={{ country: location?.country ?? "", state: location?.state ?? "", city: location?.city ?? "" }} />}
    >
      {children}
    </AppShell>
  );
}
