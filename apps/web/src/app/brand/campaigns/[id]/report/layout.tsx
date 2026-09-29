import type { ReactNode } from "react";
import { FeatureGate } from "@/components/access/FeatureGate";

// Access Control → "Campaign performance report" (added from "Add a function").
export default function Layout({ children }: { children: ReactNode }) {
  return <FeatureGate featureKey="brand.campaign_report">{children}</FeatureGate>;
}
