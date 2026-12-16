import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";

export const metadata: Metadata = { title: "Privacy Policy · BrandGills" };

export default function PrivacyPage() {
  return <LegalPage docKey="privacy" />;
}
