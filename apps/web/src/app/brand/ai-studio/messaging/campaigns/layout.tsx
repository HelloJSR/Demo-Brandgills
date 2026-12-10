import "../../../../whatsapp-suite.css";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { AI_MARKETING_LIVE } from "@/lib/ai-marketing";
import { waMissingMigration } from "@/lib/whatsapp/data";

// Brand → AI Content Studio → Messaging → Campaigns: send a WhatsApp message to many
// contacts at once. The same campaigns as WhatsApp Marketing, inside the studio frame
// (no WhatsApp side menu). Closed while WhatsApp Campaigns is closed on the live site.
// The list always shows; switching WhatsApp on is asked for at New Campaign.
export default async function Layout({ children }: { children: ReactNode }) {
  if (!AI_MARKETING_LIVE) notFound();
  const missing = await waMissingMigration();
  if (missing) {
    return (
      <div className="ccal-card">
        <div className="ccal-empty">
          <b>Campaigns are almost ready</b>
          WhatsApp needs its database update first (migration {missing}).
        </div>
      </div>
    );
  }
  // The list, wizard and campaign pages each say "Test mode" themselves.
  return <div className="wa st-wa">{children}</div>;
}
