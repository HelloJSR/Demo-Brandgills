import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { runSalesAutoDeactivate } from "@/lib/sales-auto-deactivate";
import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { AppShell, type ShellNotification } from "@/components/shell/AppShell";
import { getShellExtras } from "@/lib/shell-extras";
import { getSalesLocation, SALES_LOCATION_COOKIE } from "@/lib/admin/location";
import { AdminLocationFilter } from "@/components/admin/AdminLocationFilter";
import { WatchHowMount } from "@/components/learn/LearnServer";
import { getTutorialSettings } from "@/lib/tutorials";

// Sales portal (§4.22) — same console chrome as the Admin Portal.
export default async function SalesLayout({ children }: { children: ReactNode }) {
  const profile = await requireRole("sales");
  // "No new sale for N days" (set by the admin for this member) ran out: the account is off now.
  if ((await runSalesAutoDeactivate(profile.id).catch(() => [])).length) redirect("/account-status");
  const supabase = await createClient();

  const [{ data: notifRows }, { count: pendingCommissions }, extras, location] = await Promise.all([
    supabase.from("notifications").select("id, category, title, sub, unread, created_at").eq("profile_id", profile.id).order("created_at", { ascending: false }).limit(6),
    supabase.from("referral_sales").select("id", { count: "exact", head: true }).eq("sales_id", profile.id).eq("status", "pending"),
    getShellExtras(),
    getSalesLocation(),
  ]);

  const notifications: ShellNotification[] = (notifRows ?? []).map((n) => ({
    id: n.id,
    category: n.category,
    title: n.title,
    sub: n.sub,
    unread: n.unread,
    time: new Date(n.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
  }));

  return (
    <AppShell
      role="sales"
      name={profile.full_name || profile.username || "Sales member"}
      roleLabel="BBC - BrandGills Business Consultant"
      walletBalance={0}
      country={profile.country}
      notifications={notifications}
      navBadges={{ commissions: pendingCommissions ?? 0 }}
      navLocks={(await getTutorialSettings()).panels.sales.learn ? undefined : { "/sales/learn": "off" }}
      help={<WatchHowMount profile={profile} />}
      banners={extras.banners}
      idleTimeoutMinutes={extras.idleTimeoutMinutes}
      branding={extras.branding}
      workspaceSub={profile.referral_code ? `Code ${profile.referral_code}` : "Referral code pending"}
      topbarExtra={
        <AdminLocationFilter
          initial={{ country: location?.country ?? "", state: location?.state ?? "", city: location?.city ?? "" }}
          cookie={SALES_LOCATION_COOKIE}
          title="Show your dashboard, customers and sales for one country, state or city"
        />
      }
    >
      {children}
    </AppShell>
  );
}
