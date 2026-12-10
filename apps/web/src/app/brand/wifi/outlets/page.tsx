import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { siteUrl } from "@/lib/email-template";
import { PageHeader } from "@/components/ui/PageHeader";
import { WifiOutlets } from "@/components/wifi/WifiOutlets";
import { getWifiGuests, getWifiLive, getWifiOutletHealth, getWifiOutlets, getWifiSettings, wifiTimeZone, nowMs } from "@/lib/wifi/data";
import { walledGarden } from "@/lib/wifi/upgrades";

// WiFi Marketing → Outlets: the brand's stores, each with its own code, WiFi
// name and QR poster, plus store health, router setup and the poster designer.
export default async function WifiOutletsPage({ searchParams }: { searchParams: Promise<{ setup?: string }> }) {
  const [{ setup }, profile] = await Promise.all([searchParams, getCurrentProfile()]);
  const tz = wifiTimeZone(profile.country);
  const now = nowMs();
  const settings = await getWifiSettings(profile.id);
  const [outlets, guests, health, live, role] = await Promise.all([
    getWifiOutlets(profile.id),
    getWifiGuests(profile.id),
    getWifiOutletHealth(profile.id, tz, now),
    getWifiLive(profile.id, settings.session_hours),
    currentWorkspaceRole(),
  ]);
  // Guests who logged in within the WiFi session time are most likely still online.
  const onlineAt = (id: string) => new Set(live.filter((v) => v.outlet_id === id).map((v) => v.guest?.id ?? v.id)).size;
  const stats = Object.fromEntries(
    outlets.map((o) => [
      o.id,
      {
        today: health[o.id]?.today ?? 0,
        online: onlineAt(o.id),
        guests: guests.filter((g) => g.first_outlet_id === o.id || g.last_outlet_id === o.id).length,
      },
    ]),
  );
  return (
    <div>
      <PageHeader title="Outlets" sub="Your stores. Each one has its own code, WiFi name and QR poster, so every visit is saved under the right store." />
      <WifiOutlets
        outlets={outlets}
        stats={stats}
        health={health}
        now={now}
        garden={walledGarden(siteUrl(), process.env.NEXT_PUBLIC_SUPABASE_URL)}
        initialSetup={setup}
        brandName={profile.business_name || profile.full_name || "Free WiFi"}
        portalBase={siteUrl()}
        sessionHours={settings.session_hours}
        canEdit={role !== "viewer"}
      />
    </div>
  );
}
