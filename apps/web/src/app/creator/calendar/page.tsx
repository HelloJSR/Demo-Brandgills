import { getCurrentProfile } from "@/lib/auth/require-role";
import { getUpcomingEvents, getMyRegisteredEventIds } from "@/lib/events-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { EventsBoard } from "@/components/events/EventsBoard";

export default async function CreatorCalendarPage() {
  const profile = await getCurrentProfile();
  const [events, registeredIds] = await Promise.all([getUpcomingEvents(), getMyRegisteredEventIds(profile.id)]);

  return (
    <div>
      <PageHeader title="Events" sub="Masterclasses, summits and meetups published by BrandGills." />
      <EventsBoard events={events} registeredIds={registeredIds} basePath="/creator/calendar" />
    </div>
  );
}
