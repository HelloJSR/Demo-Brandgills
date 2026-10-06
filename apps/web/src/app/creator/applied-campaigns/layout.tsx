import type { ReactNode } from "react";
import { FeatureGate } from "@/components/access/FeatureGate";

export default function Layout({ children }: { children: ReactNode }) {
  return <FeatureGate featureKey="creator.applied_campaigns">{children}</FeatureGate>;
}
