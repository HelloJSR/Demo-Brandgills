import "../../content-studio.css";
import "../../content-studio-emails.css";
import "../../whatsapp-suite.css";
import { StudioMessages } from "@/components/content-studio/StudioMessages";
import type { StudioMessage } from "@/lib/content-studio/message-types";

// Local preview of AI Content Studio → Messaging with sample WhatsApp templates and no
// contacts (the real page, /brand/ai-studio/messaging, needs a signed-in brand). Saving
// needs a session, so it answers with an error here. Never served on the live site (proxy.ts).
export const dynamic = "force-dynamic";

function sample(): StudioMessage[] {
  const now = Date.now();
  const base = { language: "en", header_media_url: null, header_media_name: null, header_example: null, examples: [], rejection_reason: null, provider_name: null } as const;
  const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  return [
    { ...base, id: "m1", name: "diwali_offer_v1", category: "marketing", header_type: "text", header_text: "Diwali Sale is live 🪔", body: "Hi {{1}}, our Diwali sale is here! Get 20% off on everything till Sunday. Use code DIWALI20 at checkout.", examples: ["Aditi"], footer: "Reply STOP to opt out", buttons: [{ type: "url", text: "Shop now", value: "https://example.com/sale" }, { type: "quick_reply", text: "Not interested" }], status: "approved", tags: ["Offers", "Festive"], created_at: at(75) },
    { ...base, id: "m2", name: "order_follow_up", category: "utility", header_type: "none", header_text: null, body: "Hi {{1}}, thanks for your order! It's packed and leaves our store today. We'll share the tracking link soon.", examples: ["Rahul"], footer: null, buttons: [], status: "pending", tags: ["Follow-up"], created_at: at(60 * 20) },
    { ...base, id: "m3", name: "winback_10_off", category: "marketing", header_type: "none", header_text: null, body: "We miss you, {{1}}! Here's 10% off your next visit. Show this message at the counter.", examples: ["Sara"], footer: null, buttons: [], status: "rejected", rejection_reason: "The message looks like promotional content without an opt-out.", tags: [], created_at: at(60 * 24 * 6) },
  ];
}

export default function Page() {
  return (
    <>
      <StudioMessages messages={sample()} contacts={0} missing={null} live={false} canEdit isDev businessName="Luxeva Cosmetics" campaignHref="/brand/marketing/whatsapp/campaigns/new" />
    </>
  );
}
