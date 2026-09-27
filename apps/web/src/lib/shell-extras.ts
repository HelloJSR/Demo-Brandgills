import { createClient } from "@/lib/supabase/server";
import { getPlatformSettings } from "@/lib/platform-settings";
import type { ShellBanner } from "@/components/shell/AnnouncementBar";
import type { ShellBranding } from "@/components/shell/AppShell";

// Admin-controlled chrome for the Creator/Brand portal shells: live
// announcements targeted at this role (RLS already filters by audience and
// schedule), the maintenance-mode notice, and the idle sign-out period.
/** Sidebar identity from Admin → Settings → Branding. */
export function brandingOf(settings: Awaited<ReturnType<typeof getPlatformSettings>>): ShellBranding {
  return { name: settings.general.platform_name || "BrandGills", logoUrl: settings.branding.logo_url || null, tagline: settings.branding.tagline || null };
}

export async function getShellExtras(): Promise<{ banners: ShellBanner[]; idleTimeoutMinutes: number; branding: ShellBranding }> {
  const supabase = await createClient();
  const [settings, { data }] = await Promise.all([
    getPlatformSettings(),
    supabase
      .from("announcements")
      .select("id, kind, title, body, image_url, cta_label, cta_url, schedule_mode, event_starts_at, event_ends_at, venue_name, venue_address, venue_map_url, location_mode, online_url, online_code")
      .eq("active", true)
      .order("starts_at", { ascending: false })
      .limit(3),
  ]);

  const banners: ShellBanner[] = (data ?? []) as ShellBanner[];
  if (settings.general.maintenance_mode) {
    banners.unshift({
      id: "maintenance",
      kind: "maintenance",
      title: "Scheduled maintenance",
      body: "Some features may be briefly unavailable while we update BrandGills.",
      image_url: null,
      cta_label: null,
      cta_url: null,
      schedule_mode: "none",
      event_starts_at: null,
      event_ends_at: null,
      venue_name: null,
      venue_address: null,
      venue_map_url: null,
      location_mode: "none",
      online_url: null,
      online_code: null,
    });
  }
  return { banners, idleTimeoutMinutes: settings.general.session_timeout_minutes, branding: brandingOf(settings) };
}
