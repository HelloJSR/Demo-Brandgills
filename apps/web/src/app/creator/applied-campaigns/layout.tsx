import type { ReactNode } from "react";
import { FeatureGate } from "@/components/access/FeatureGate";

// Admin → Access Control decides whether this section is free, needs a
// one-time credit unlock, or is turned off.
export default function Layout({ children }: { children: ReactNode }) {
  return <FeatureGate featureKey="creator.applied_campaigns">{children}</FeatureGate>;
}
