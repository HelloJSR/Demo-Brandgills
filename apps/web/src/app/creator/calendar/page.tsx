import { getCurrentProfile } from "@/lib/auth/require-role";
import { getUpcomingEvents, getMyRegisteredEventIds } from "@/lib/events-data";
import { parseLocation } from "@/lib/geo-regions";
import { PageHeader } from "@/components/ui/PageHeader";
import { EventsBoard } from "@/components/events/EventsBoard";

export default async function CreatorCalendarPage() {
  const profile = await getCurrentProfile();
  const [allEvents, registeredIds] = await Promise.all([getUpcomingEvents(), getMyRegisteredEventIds(profile.id)]);

  // The panel follows the country chosen at registration: online events,
  // events with no recognisable country, events in the creator's country, and
  // anything they've already registered for.
  const events = profile.country
    ? allEvents.filter((e) => {
        if (e.is_virtual || registeredIds.has(e.id)) return true;
        const country = parseLocation(e.location).country;
        return !country || country === profile.country;
      })
    : allEvents;

  return (
    <div>
      <PageHeader title="Events" sub="Masterclasses, summits and meetups published by BrandGills — online and in your country." />
      <EventsBoard events={events} registeredIds={registeredIds} basePath="/creator/calendar" />
    </div>
  );
}
