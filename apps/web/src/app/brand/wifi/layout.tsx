import type { ReactNode } from "react";
import { FeatureGate } from "@/components/access/FeatureGate";
import { EmptyState } from "@/components/ui/EmptyState";
import { wifiMissingMigration } from "@/lib/wifi/data";
import "../../wifi.css";
import "../../wifi-portal.css";
import "../../wifi-upgrades.css";
import { setupPending } from "@/lib/setup-pending";

// WiFi Marketing: guests join a store's WiFi through a short BrandGills form.
// Admin → Access Control decides whether brands get this section.
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <FeatureGate featureKey="brand.wifi">
      <Ready>{children}</Ready>
    </FeatureGate>
  );
}

async function Ready({ children }: { children: ReactNode }) {
  if (await wifiMissingMigration()) {
    return <EmptyState icon="wifi" title="WiFi Marketing is almost ready" desc={setupPending("Run migration 0087_wifi_marketing.sql in Supabase to switch it on.")} />;
  }
  return <>{children}</>;
}
