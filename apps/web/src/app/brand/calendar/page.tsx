import { getCurrentProfile } from "@/lib/auth/require-role";
import { getUpcomingEvents, getMyRegisteredEventIds } from "@/lib/events-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { EventsBoard } from "@/components/events/EventsBoard";

export default async function BrandCalendarPage() {
  const profile = await getCurrentProfile();
  const [events, registeredIds] = await Promise.all([getUpcomingEvents(), getMyRegisteredEventIds(profile.id)]);

  return (
    <div>
      <PageHeader
        title="Events & Networking Studio"
        sub="Connect with top-tier creators and fellow brands. All event dates and registration links are published by BrandGills Admin."
      />
      <EventsBoard events={events} registeredIds={registeredIds} basePath="/brand/calendar" />
    </div>
  );
}
