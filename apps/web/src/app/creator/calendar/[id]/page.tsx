import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getEventById, getMyRegisteredEventIds } from "@/lib/events-data";
import { EventDetailView } from "@/components/events/EventDetailView";

export default async function CreatorEventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const [event, registeredIds] = await Promise.all([getEventById(id), getMyRegisteredEventIds(profile.id)]);
  if (!event) notFound();

  return <EventDetailView event={event} registered={registeredIds.has(event.id)} basePath="/creator/calendar" />;
}
