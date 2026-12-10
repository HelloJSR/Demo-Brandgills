import type { ReactNode } from "react";
import { FeatureGate } from "@/components/access/FeatureGate";

// The drag-and-drop email builder is part of AI Content Studio, so the same
// Access Control switch decides who can open it. AppShell shows it full screen.
export default function Layout({ children }: { children: ReactNode }) {
  return <FeatureGate featureKey="brand.ai_studio">{children}</FeatureGate>;
}
