import "../../content-studio.css";
import "../../content-studio-emails.css";
import "../../email-suite.css";
import { StudioEmails } from "@/components/content-studio/StudioEmails";
import type { StudioTemplate } from "@/lib/content-studio/email-types";

// Local preview of AI Content Studio → Emails with sample templates and no customers
// (the real page, /brand/ai-studio/emails, needs a signed-in brand). Saving needs a
// session, so it answers with an error here. Never served on the live site (proxy.ts).
export const dynamic = "force-dynamic";

function sample(): StudioTemplate[] {
  const now = Date.now();
  const t = (id: string, name: string, subject: string, body: string, tags: string[], minutesAgo: number): StudioTemplate => {
    const at = new Date(now - minutesAgo * 60_000).toISOString();
    return { id, name, subject, body, tags, created_at: at, updated_at: at };
  };
  return [
    t("t1", "First 10 Percent Off", "{{first_name}}, here's 10% off your first order", "Hi {{first_name}},\n\nThanks for joining {{brand_name}}! Here's 10% off your first order with the code WELCOME10.\n\nThe code works until Sunday.\n\nSee you soon,\n{{brand_name}}", ["Offers", "Welcome"], 62),
    t("t2", "Diwali greetings", "Happy Diwali from {{brand_name}} 🪔", "Hi {{first_name}},\n\nWishing you and your family a bright and happy Diwali.\n\nWarm wishes,\n{{brand_name}}", ["Festive"], 60 * 26),
    t("t3", "Back in stock", "It's back, {{first_name}}!", "Hi {{first_name}},\n\nThe item you liked is back in stock. Sizes go fast, so grab yours today.\n\n{{brand_name}}", [], 60 * 24 * 9),
  ];
}

export default function Page() {
  return (
    <>
      <StudioEmails initialTemplates={sample()} initialCustomers={0} missing={null} canEdit isDev brandName="Luxeva Cosmetics" sender="Luxeva Cosmetics" sent30={1240} />
    </>
  );
}
