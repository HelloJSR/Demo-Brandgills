import "../content-studio.css";
import { ContentCalendar } from "@/components/content-studio/ContentCalendar";
import type { CsChannel, CsItem, CsSource, CsStatus } from "@/lib/content-studio/types";

// Local preview of the real AI Content Studio calendar component with sample data
// (the real page, /brand/ai-studio, needs a signed-in brand). Saving needs a session,
// so Create / Reschedule / Delete answer with an error here. Never served on the live site (proxy.ts).
export const dynamic = "force-dynamic";

function sample(): CsItem[] {
  const now = new Date();
  let n = 0;
  const at = (days: number, h: number, m = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, h, m).toISOString();
  const mk = (name: string, channel: CsChannel, days: number, h: number, m: number, status: CsStatus, ready: boolean, source: CsSource = "planner"): CsItem => {
    const id = `s${++n}`;
    return { key: `${source}:${id}`, id, source, channel, name, brief: null, status, ready, start: at(days, h, m), href: source === "planner" ? null : `/brand/marketing/${source}/campaigns/${id}` };
  };
  return [
    mk("Festive offer blast", "email", -22, 10, 0, "sent", true, "email"),
    mk("Festive reel with 3 creators", "social", -21, 18, 30, "sent", true),
    mk("Back-in-stock alert", "whatsapp", -17, 12, 0, "sent", true, "whatsapp"),
    mk("Weekend flash sale", "push", -14, 9, 0, "sent", true),
    mk("Creator spotlight carousel", "social", -10, 17, 0, "failed", true),
    mk("Black Friday early access", "email", -4, 8, 0, "sent", true),
    mk("Black Friday countdown", "whatsapp", -3, 20, 0, "sent", true, "whatsapp"),
    mk("Cyber Monday deals", "whatsapp", 0, 21, 30, "scheduled", true, "whatsapp"),
    mk("New collection launch", "email", 0, 22, 41, "draft", false),
    mk("Cyber Monday story", "social", 0, 23, 0, "scheduled", true),
    mk("National Day greetings", "social", 2, 9, 0, "scheduled", true),
    mk("National Day offer", "whatsapp", 2, 11, 0, "draft", false),
    mk("Loyalty points reminder", "email", 5, 10, 0, "draft", true),
    mk("Year-end sale", "email", 15, 8, 30, "scheduled", true),
  ];
}

export default function Page() {
  return (
    <>
      <ContentCalendar initialItems={sample()} canEdit plannerMissing={false} isDev suiteLinks={{ whatsapp: "/brand/marketing/whatsapp/campaigns/new", email: "/brand/marketing/email/campaigns/new" }} audience={128} aiEnabled />
    </>
  );
}
