import { getCurrentProfile } from "@/lib/auth/require-role";
import { getUpcomingEvents, getMyRegisteredEventIds } from "@/lib/events-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { EventsBoard } from "@/components/events/EventsBoard";

export default async function SalesCalendarPage() {
  const profile = await getCurrentProfile();
  const [events, registeredIds] = await Promise.all([getUpcomingEvents(), getMyRegisteredEventIds(profile.id)]);

  return (
    <div>
      <PageHeader title="Events" sub="Meet brands and creators in person or online. All event dates and registration links are published by BrandGills Admin." />
      <EventsBoard events={events} registeredIds={registeredIds} basePath="/sales/calendar" showRegistered={false} />
    </div>
  );
}
