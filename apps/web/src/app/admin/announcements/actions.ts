"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { uaeToIso } from "@/lib/announcements";
import { ANNOUNCEMENT_KINDS, AUDIENCE_ACCOUNT_TYPES } from "@brandgills/shared";
import type { AdminActionState } from "@/components/admin/ActionForm";

const NOTIFY_BATCH = 500;

// Fans an announcement out as an in-app notification to every active user
// in its audience (§4.17 "Administrators can publish platform-wide
// announcements … feature updates, and promotional messages").
async function fanOut(announcementId: string, title: string, body: string, audience: string[]): Promise<number> {
  const admin = createAdminClient();
  let sent = 0;
  for (let from = 0; ; from += NOTIFY_BATCH) {
    let q = admin.from("profiles").select("id").eq("status", "active").neq("account_type", "admin").range(from, from + NOTIFY_BATCH - 1);
    if (audience.length) q = q.in("account_type", audience);
    const { data } = await q;
    const ids = (data ?? []).map((p) => p.id as string);
    if (ids.length === 0) break;
    await admin.from("notifications").insert(ids.map((id) => ({ profile_id: id, category: "announcement", title, sub: body.slice(0, 280), link_route: null, unread: true })));
    sent += ids.length;
    if (ids.length < NOTIFY_BATCH) break;
  }
  await admin.from("announcements").update({ notified_at: new Date().toISOString() }).eq("id", announcementId);
  return sent;
}

function revalidateAll() {
  revalidatePath("/admin/announcements");
  revalidatePath("/brand", "layout");
  revalidatePath("/creator", "layout");
}

const text = (fd: FormData, key: string, max = 2000) => String(fd.get(key) ?? "").trim().slice(0, max);
const isHttps = (url: string) => /^https:\/\/[^\s]+$/i.test(url);

/** Parses the announcement drawer form into a DB row, or returns an error message. */
function parseForm(fd: FormData): Record<string, unknown> | string {
  const kind = text(fd, "kind");
  const title = text(fd, "title", 150);
  const body = text(fd, "body", 2000);
  const audience = fd.getAll("audience").map(String).filter((a) => (AUDIENCE_ACCOUNT_TYPES as readonly string[]).includes(a));
  if (!(ANNOUNCEMENT_KINDS as readonly string[]).includes(kind)) return "Choose a type.";
  if (!title) return "Add a title.";
  if (!body) return "Add a message.";

  // Banner: only images uploaded to our own announcement-media bucket.
  const imageUrl = text(fd, "image_url", 600);
  const bucketPrefix = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/announcement-media/`;
  if (imageUrl && !imageUrl.startsWith(bucketPrefix)) return "Upload the banner using the upload box.";

  const ctaLabel = text(fd, "cta_label", 40);
  const ctaUrl = text(fd, "cta_url", 500);
  if ((ctaLabel && !ctaUrl) || (!ctaLabel && ctaUrl)) return "Add both a button label and a link, or leave both empty.";
  if (ctaUrl && !isHttps(ctaUrl)) return "Button link must start with https://";

  // Schedule (UAE time).
  const scheduleMode = text(fd, "schedule_mode") || "none";
  let eventStart: string | null = null;
  let eventEnd: string | null = null;
  if (scheduleMode === "single") {
    const date = text(fd, "single_date");
    const startTime = text(fd, "single_start_time");
    const endTime = text(fd, "single_end_time");
    eventStart = uaeToIso(date, startTime);
    if (!eventStart) return "Pick the date.";
    if (endTime) {
      eventEnd = uaeToIso(date, endTime);
      if (!eventEnd || eventEnd <= eventStart) return "End time must be after the start time.";
    }
  } else if (scheduleMode === "range") {
    eventStart = uaeToIso(text(fd, "range_start_date"), text(fd, "range_start_time"));
    eventEnd = uaeToIso(text(fd, "range_end_date"), text(fd, "range_end_time") || "23:59");
    if (!eventStart || !eventEnd) return "Pick both a start and an end date.";
    if (eventEnd <= eventStart) return "End must be after the start.";
  } else if (scheduleMode !== "none") {
    return "Choose a schedule option.";
  }

  // Location: a physical venue, or online via a shared link (+ optional code).
  const locationMode = text(fd, "location_mode") || "none";
  if (!["none", "venue", "online"].includes(locationMode)) return "Choose a location option.";
  const isVenue = locationMode === "venue";
  const isOnline = locationMode === "online";
  const venueName = isVenue ? text(fd, "venue_name", 150) : "";
  const venueAddress = isVenue ? text(fd, "venue_address", 300) : "";
  const venueMap = isVenue ? text(fd, "venue_map_url", 500) : "";
  if (isVenue && !venueName && !venueAddress) return "Add the venue name or address.";
  if (venueMap && !isHttps(venueMap)) return "Map link must start with https://";
  const onlineUrl = isOnline ? text(fd, "online_url", 500) : "";
  const onlineCode = isOnline ? text(fd, "online_code", 100) : "";
  if (isOnline && !onlineUrl) return "Add the link people should open.";
  if (onlineUrl && !isHttps(onlineUrl)) return "The shared link must start with https://";

  // Visibility window: goes live now or at a set time; hides automatically
  // when the scheduled event ends, or on the "show until" date otherwise.
  const publishMode = text(fd, "publish_mode") || "now";
  let startsAt = new Date().toISOString();
  if (publishMode === "later") {
    const at = uaeToIso(text(fd, "publish_date"), text(fd, "publish_time"));
    if (!at) return "Pick when it should go live.";
    startsAt = at;
  }
  let endsAt: string | null = null;
  if (scheduleMode === "single") {
    endsAt = eventEnd ?? uaeToIso(text(fd, "single_date"), "23:59");
  } else if (scheduleMode === "range") {
    endsAt = eventEnd;
  } else {
    const until = text(fd, "show_until");
    if (until) endsAt = uaeToIso(until, "23:59");
  }
  if (endsAt && endsAt <= startsAt) return "It would be hidden before it goes live — check the dates.";

  return {
    kind,
    title,
    body,
    audience,
    image_url: imageUrl || null,
    cta_label: ctaLabel || null,
    cta_url: ctaUrl || null,
    schedule_mode: scheduleMode,
    event_starts_at: eventStart,
    event_ends_at: eventEnd,
    venue_name: venueName || null,
    venue_address: venueAddress || null,
    venue_map_url: venueMap || null,
    location_mode: locationMode,
    online_url: onlineUrl || null,
    online_code: onlineCode || null,
    starts_at: startsAt,
    ends_at: endsAt,
  };
}

// Create (id = null) or update an announcement from the drawer form.
export async function saveAnnouncement(id: string | null, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const row = parseForm(formData);
  if (typeof row === "string") return { error: row };
  const notify = formData.get("notify") === "on";

  const supabase = await createClient();
  let announcementId = id;
  if (id) {
    const { error } = await supabase.from("announcements").update(row).eq("id", id);
    if (error) return { error: error.message };
  } else {
    const { data, error } = await supabase
      .from("announcements")
      .insert({ ...row, created_by: admin.id })
      .select("id")
      .single();
    if (error) return { error: error.message };
    announcementId = data.id;
  }

  let sent = 0;
  if (notify && announcementId) {
    const { data: current } = await supabase.from("announcements").select("notified_at").eq("id", announcementId).single();
    if (!current?.notified_at) sent = await fanOut(announcementId, String(row.title), String(row.body), row.audience as string[]);
  }

  await logAdminAction(admin.id, id ? "announcement.update" : "announcement.create", {
    entityType: "announcement",
    entityId: announcementId ?? undefined,
    notes: String(row.title),
    metadata: { kind: row.kind, audience: row.audience, schedule: row.schedule_mode, notified: sent },
  });

  revalidateAll();
  redirect("/admin/announcements");
}

export async function setAnnouncementActive(id: string, active: boolean, _prev: AdminActionState, _formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const { error } = await supabase.from("announcements").update({ active }).eq("id", id);
  if (error) return { error: error.message };
  await logAdminAction(admin.id, active ? "announcement.activate" : "announcement.deactivate", { entityType: "announcement", entityId: id });
  revalidateAll();
  return { success: active ? "Shown again." : "Hidden." };
}

export async function notifyAnnouncement(id: string, _prev: AdminActionState, _formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const { data: a } = await supabase.from("announcements").select("id, title, body, audience, notified_at").eq("id", id).single();
  if (!a) return { error: "Announcement not found." };
  if (a.notified_at) return { error: "Already sent as a notification." };
  const sent = await fanOut(a.id, a.title, a.body, a.audience ?? []);
  await logAdminAction(admin.id, "announcement.notify", { entityType: "announcement", entityId: id, metadata: { sent } });
  revalidatePath("/admin/announcements");
  return { success: `Sent to ${sent} users.` };
}

export async function deleteAnnouncement(id: string, _prev: AdminActionState, _formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const { data: gone, error } = await supabase.from("announcements").delete().eq("id", id).select("id, title");
  if (error) return { error: error.message };
  if (!gone?.length) return { error: "Announcement not found." };
  await logAdminAction(admin.id, "announcement.delete", { entityType: "announcement", entityId: id, metadata: { title: gone[0].title } });
  revalidateAll();
  return { success: "Announcement deleted." };
}
