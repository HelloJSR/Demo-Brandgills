import type { ReactNode } from "react";
import "../wifi.css";
import "../wifi-portal.css";
import "../wifi-upgrades.css";
import "../google-reviews.css";
import { CaptiveDemoShell } from "@/components/demo/CaptiveDemoShell";

// Local demo of Captive Portal → WiFi Marketing and Google Reviews: the real pages (copied
// by scripts/gen-captive-demo.cjs) with sample data and saving switched off. Never served
// on the live site (proxy.ts blocks /zz-*).
export default function Layout({ children }: { children: ReactNode }) {
  return <CaptiveDemoShell>{children}</CaptiveDemoShell>;
}
