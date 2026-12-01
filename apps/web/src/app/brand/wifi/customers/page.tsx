import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { PageHeader } from "@/components/ui/PageHeader";
import { WifiCustomers } from "@/components/wifi/WifiCustomers";
import { dayKey, getWifiGuests, getWifiOffers, getWifiOutlets, getWifiRhythm, getWifiSegments, getWifiSends, wifiTimeZone, wifiUpgradesMissing, nowMs } from "@/lib/wifi/data";
import { quickOffers } from "@/lib/wifi/upgrades";

// WiFi Marketing → Customers: every guest who logged in to the WiFi, in groups,
// with offers, tags, notes and a timeline per guest.
export default async function WifiCustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; seg?: string; send?: string }> }) {
  const [{ q, seg, send }, profile] = await Promise.all([searchParams, getCurrentProfile()]);
  const tz = wifiTimeZone(profile.country);
  const now = nowMs();
  const [guests, outlets, role, segments, sends, offers, missing, rhythm] = await Promise.all([
    getWifiGuests(profile.id),
    getWifiOutlets(profile.id),
    currentWorkspaceRole(),
    getWifiSegments(profile.id),
    getWifiSends(profile.id),
    getWifiOffers(profile.id),
    wifiUpgradesMissing(),
    // Days seen this week, weekdays or weekends, time of day: for the filters.
    getWifiRhythm(profile.id, tz, now),
  ]);
  const brandName = profile.business_name || profile.full_name || "our store";
  return (
    <div>
      <PageHeader title="Customers" sub="Everyone who logged in to your WiFi, in groups you can send offers to." />
      <WifiCustomers
        guests={guests}
        outlets={outlets.map((o) => ({ id: o.id, name: o.name }))}
        tz={tz}
        canEdit={role !== "viewer"}
        initialQuery={q ?? ""}
        segments={segments}
        sends={sends}
        offers={quickOffers(brandName, offers.filter((o) => o.active))}
        brandName={brandName}
        now={now}
        month={Number(dayKey(new Date(now), tz).slice(5, 7))}
        initialSeg={seg ?? "all"}
        autoSend={send === "1"}
        upgradesReady={!missing}
        rhythm={rhythm}
      />
    </div>
  );
}
