import type { ReactNode } from "react";
import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { AppShell, type ShellNotification } from "@/components/shell/AppShell";

export default async function CreatorLayout({ children }: { children: ReactNode }) {
  const profile = await requireRole("creator");
  const supabase = await createClient();

  const [{ data: notifRows }, { data: creatorProfile }] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, category, title, sub, unread, created_at")
      .eq("profile_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase.from("creator_profiles").select("avatar_url").eq("profile_id", profile.id).maybeSingle(),
  ]);

  const notifications: ShellNotification[] = (notifRows ?? []).map((n) => ({
    id: n.id,
    category: n.category,
    title: n.title,
    sub: n.sub,
    unread: n.unread,
    time: new Date(n.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
  }));

  const name = profile.full_name || profile.username || "Creator";

  return (
    <AppShell
      role="creator"
      name={name}
      avatarUrl={creatorProfile?.avatar_url ?? null}
      walletBalance={profile.wallet_balance ?? 0}
      notifications={notifications}
    >
      {children}
    </AppShell>
  );
}
