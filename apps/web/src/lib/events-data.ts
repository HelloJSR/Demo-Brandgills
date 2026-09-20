import { createClient } from "@/lib/supabase/server";

export interface PlatformEvent {
  id: string;
  title: string;
  description: string | null;
  category: string;
  cover_url: string | null;
  location: string | null;
  is_virtual: boolean;
  host_name: string | null;
  start_at: string;
  end_at: string | null;
  info_url: string | null;
}

export async function getUpcomingEvents(): Promise<PlatformEvent[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("events")
    .select("id, title, description, category, cover_url, location, is_virtual, host_name, start_at, end_at, info_url")
    .order("start_at", { ascending: true });
  return data ?? [];
}

export async function getMyRegisteredEventIds(creatorId: string): Promise<Set<string>> {
  const supabase = await createClient();
  const { data } = await supabase.from("event_registrations").select("event_id").eq("creator_id", creatorId);
  return new Set((data ?? []).map((r) => r.event_id));
}

export async function getEventById(id: string): Promise<PlatformEvent | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("events")
    .select("id, title, description, category, cover_url, location, is_virtual, host_name, start_at, end_at, info_url")
    .eq("id", id)
    .maybeSingle();
  return data ?? null;
}
