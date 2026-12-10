import type { ReactNode } from "react";

// The local AI Studio demo (/zz-ai-studio) is always open: no Access Control gate.
export function FeatureGate({ children }: { featureKey: string; children: ReactNode }) {
  return <>{children}</>;
}
