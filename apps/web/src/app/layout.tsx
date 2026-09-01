import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BrandGills — AI Powered Marketing Platform",
  description: "AI-Powered Influencer & Brand Collaboration Platform",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
