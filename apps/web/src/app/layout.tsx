import type { Metadata } from "next";
import { getPlatformSettings } from "@/lib/platform-settings";
import { FormValidation } from "@/components/ui/FormValidation";
import "./globals.css";
import "./fonts.css";
import "./admin.css";
import "./admin-console.css";
import "./access-matrix.css";
import "./creator-social.css";
import "./creator-shell.css";
import "./creator-pages.css";
import "./creator-refine.css";
import "./chat-focus.css";
import "./handmade.css";
import "./campaign-detail.css";
import "./notifications.css";
import "./invoices.css";
import "./search-palette.css";
import "./find-collabs.css";
import "./creator-dashboard.css";
import "./console-unify.css";
import "./creator-theme.css";
import "./auth-light.css";
import "./ai-assist.css";
import "./pdf-viewer.css";
import "./collab-card.css";
import "./apply-pitch.css";
import "./chat-lock.css";
import "./identity.css";
import "./nearby.css";
import "./rich-text.css";
import "./billing.css";
import "./admin-users.css";
import "./admin-chats.css";
import "./portfolio-showcase.css";
import "./profile-health-banner.css";
import "./audience-chart.css";
import "./deliverables-builder.css";
import "./verified-badge.css";
import "./discovery-card.css";
import "./date-range.css";
import "./form-fullscreen.css";
import "./profile-form.css";
import "./navy-theme.css";
import "./admin-skin.css";
import "./commission-rules.css";
import "./checkout-offers.css";
import "./legal-page.css";
import "./complete-account.css";
import "./responsive.css";
// Light theme: selected options / tabs / chips in the charcoal of the selected menu item (see the file).
import "./gold-highlight.css";
// Light theme: every other selected / active / focused state that painted gold turns charcoal too.
import "./light-no-gold.css";
// Last: keeps every panel inside the screen at any size, zoom, phone or iOS (see the file).
import "./ui-guard.css";
import { OverflowCheck } from "@/components/dev/OverflowCheck";
import { UI_ZOOM_SCRIPT } from "@/lib/ui-zoom";

// Fonts load in the visitor's browser from Google Fonts (see FONTS_URL), not while the site is being built,
// so a build can never fail because Google Fonts was unreachable. The --font-* names that the CSS uses are
// defined in fonts.css; if the fonts can't load, the browser uses its own fallback and the site still works.
const FONTS_URL =
  "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Fraunces:ital,wght@1,500;1,600&family=Dancing+Script&family=Caveat&family=Sacramento&family=Great+Vibes&family=Alex+Brush&family=Satisfy&display=swap";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getPlatformSettings();
  const name = settings.general.platform_name || "BrandGills";
  return {
    title: `${name} — AI Powered Marketing Platform`,
    description: "AI-Powered Influencer & Brand Collaboration Platform",
    ...(settings.branding.favicon_url ? { icons: { icon: settings.branding.favicon_url } } : {}),
  };
}

// Applies the saved theme choice before first paint so switching themes
// never flashes the wrong one first. First-time visitors (no saved
// preference yet) get dark mode; light only when they picked it. Static,
// developer-authored script — no user input ever reaches it.
const THEME_INIT_SCRIPT = `
try {
  if (localStorage.getItem("bg-theme") === "light") document.documentElement.setAttribute("data-theme", "light");
} catch (e) {}
`;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Admin → Branding accent colour; validated as #rrggbb when saved.
  const accent = (await getPlatformSettings()).branding.accent_color;
  const accentCss = /^#[0-9a-f]{6}$/i.test(accent) ? `html:root #app#app, html:root .auth-shell { --color-gold: ${accent}; --color-gold-light: ${accent}; --color-gold-soft: ${accent}22; --db-accent: ${accent}; --db-accent-2: ${accent}; }` : "";
  return (
    <html
      lang="en"
      className="h-full antialiased"
      suppressHydrationWarning
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href={FONTS_URL} />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {/* Compact layout on Windows laptops with display scaling — static script, see lib/ui-zoom.ts. */}
        <script dangerouslySetInnerHTML={{ __html: UI_ZOOM_SCRIPT }} />
        {accentCss && <style dangerouslySetInnerHTML={{ __html: accentCss }} />}
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        <FormValidation />
        {process.env.NODE_ENV === "development" && <OverflowCheck />}
      </body>
    </html>
  );
}
