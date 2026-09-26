import type { Metadata } from "next";
import { IBM_Plex_Sans, Dancing_Script, Caveat, Sacramento, Great_Vibes, Alex_Brush, Satisfy, Plus_Jakarta_Sans, Fraunces } from "next/font/google";
import "./globals.css";
import "./admin.css";
import "./admin-console.css";
import "./access-matrix.css";
import "./ai-studio.css";
import "./creator-social.css";
import "./creator-shell.css";
import "./creator-pages.css";
import "./creator-refine.css";
import "./chat-focus.css";
import "./campaign-detail.css";
import "./notifications.css";
import "./invoices.css";
import "./search-palette.css";
import "./find-collabs.css";
import "./creator-dashboard.css";
import "./console-unify.css";
import "./creator-theme.css";
import "./auth-light.css";

// Self-hosted + preloaded via next/font instead of the old globals.css
// @import (a render-blocking cross-origin request to fonts.googleapis.com
// before any text could paint).
const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-plex",
  display: "swap",
});

// The "type your signature" style choices in the agreement signature pad
// (SignaturePad.tsx) — self-hosted the same way as the body font.
const dancingScript = Dancing_Script({ subsets: ["latin"], variable: "--font-sig-elegant", display: "swap" });
const caveat = Caveat({ subsets: ["latin"], variable: "--font-sig-casual", display: "swap" });
const sacramento = Sacramento({ subsets: ["latin"], weight: "400", variable: "--font-sig-formal", display: "swap" });
const greatVibes = Great_Vibes({ subsets: ["latin"], weight: "400", variable: "--font-sig-classic", display: "swap" });
const alexBrush = Alex_Brush({ subsets: ["latin"], weight: "400", variable: "--font-sig-bold", display: "swap" });
const satisfy = Satisfy({ subsets: ["latin"], weight: "400", variable: "--font-sig-playful", display: "swap" });
// Creator portal (social styling): UI font + an editorial italic accent.
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap" });
const fraunces = Fraunces({ subsets: ["latin"], style: ["italic"], weight: ["500", "600"], variable: "--font-fraunces", display: "swap" });

export const metadata: Metadata = {
  title: "BrandGills — AI Powered Marketing Platform",
  description: "AI-Powered Influencer & Brand Collaboration Platform",
};

// Applies the saved theme choice before first paint so switching themes
// never flashes the wrong one first. First-time visitors (no saved
// preference yet) default to light. Static, developer-authored script —
// no user input ever reaches it.
const THEME_INIT_SCRIPT = `
try {
  var t = localStorage.getItem("bg-theme");
  if (t !== "dark") document.documentElement.setAttribute("data-theme", "light");
} catch (e) {
  document.documentElement.setAttribute("data-theme", "light");
}
`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`h-full antialiased ${ibmPlexSans.variable} ${dancingScript.variable} ${caveat.variable} ${sacramento.variable} ${greatVibes.variable} ${alexBrush.variable} ${satisfy.variable} ${jakarta.variable} ${fraunces.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
