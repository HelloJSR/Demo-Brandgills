import type { Metadata } from "next";
import "./globals.css";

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
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
