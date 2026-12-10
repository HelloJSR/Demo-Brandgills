import type { ReactNode } from "react";
import { FeatureGate } from "@/components/access/FeatureGate";
import { EmptyState } from "@/components/ui/EmptyState";
import { loyaltyMissingMigration } from "@/lib/loyalty/data";
import { wifiMissingMigration } from "@/lib/wifi/data";
import "../../wifi.css";
import "../../loyalty.css";

// Loyalty & Coupons: points, stamp card, rewards, coupons, wallet card and the
// counter screen. Admin → Access Control decides whether brands get this section.
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <FeatureGate featureKey="brand.loyalty">
      <Ready>{children}</Ready>
    </FeatureGate>
  );
}

async function Ready({ children }: { children: ReactNode }) {
  const [wifi, loyalty] = await Promise.all([wifiMissingMigration(), loyaltyMissingMigration()]);
  if (wifi || loyalty) {
    return (
      <EmptyState
        icon="loyalty"
        title="Loyalty & Coupons is almost ready"
        desc={`Run ${[wifi ? "0087_wifi_marketing.sql" : null, loyalty ? "0088_loyalty.sql" : null].filter(Boolean).join(" and then ")} in Supabase to switch it on.`}
      />
    );
  }
  return <>{children}</>;
}
