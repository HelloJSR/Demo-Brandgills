import type { ReactNode } from "react";
import { StudioDemoShell } from "@/components/demo/StudioDemoShell";

// Local demo of Brand → AI Content Studio: the real pages (copied into (studio)/,
// email-editor/ and message-editor/ by scripts/gen-captive-demo.cjs) running as a sample
// brand on the in-memory demo store. Never served on the live site (proxy.ts blocks /zz-*).
export default function Layout({ children }: { children: ReactNode }) {
  return <StudioDemoShell>{children}</StudioDemoShell>;
}
