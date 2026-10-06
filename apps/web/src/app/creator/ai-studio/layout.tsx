import type { ReactNode } from "react";

// "Coming Soon" for now: a normal portal page. The full-screen studio layout
// (ChatFocusBar + FeatureGate around <AiStudio />) returns when it launches.
export default function Layout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
