import type { Metadata } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import "./globals.css";

// Self-hosted + preloaded via next/font instead of the old globals.css
// @import (a render-blocking cross-origin request to fonts.googleapis.com
// before any text could paint).
const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-plex",
  display: "swap",
});

export const metadata: Metadata = {
  title: "BrandGills — AI Powered Marketing Platform",
  description: "AI-Powered Influencer & Brand Collaboration Platform",
};

// Applies a saved theme choice before first paint so switching to light
// mode never flashes dark first. Static, developer-authored script — no
// user input ever reaches it.
const THEME_INIT_SCRIPT = `
try {
  var t = localStorage.getItem("bg-theme");
  if (t === "light") document.documentElement.setAttribute("data-theme", "light");
} catch (e) {}
`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full antialiased ${ibmPlexSans.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
