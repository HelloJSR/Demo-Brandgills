"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import {
  AFTER_CONNECT,
  OFFER_CHANNELS,
  OFFER_TRIGGERS,
  REMEMBER_CHOICES,
  ROUTERS,
  SESSION_CHOICES,
  WIFI_BASE,
  cleanFields,
  storeCodePrefix,
  type OfferChannel,
  type OfferTrigger,
  type WifiSettings,
} from "@/lib/wifi/types";
import { setupPending } from "@/lib/setup-pending";
import { DEMO_PREFIX, isDemo } from "@/lib/demo/guard";
import { demoGuestVisits } from "@/lib/demo/wifi-data";
import { demoDb } from "@/lib/demo/store";
import { getCurrentProfile as demoProfile } from "@/lib/demo/captive-env";
import { cleanFilter, cleanPoster, fillMessage, filterIsEmpty, quickOffers, type GuestFilter } from "@/lib/wifi/upgrades";

// WiFi Marketing: everything the brand changes from its WiFi pages.

export type WifiResult = { ok: true; message?: string; id?: string } | { ok: false; error: string };

async function ctx() {
  // The local demo pages (/zz-captive, dev only) save into the demo store in server memory,
  // never into Supabase. isDemo() is always false on the live site.
  if (await isDemo()) return { profile: await demoProfile(), supabase: demoDb() as unknown as Awaited<ReturnType<typeof createClient>> };
  const profile = await getCurrentProfile();
  if (profile.account_type !== "brand" && profile.account_type !== "agency") return { error: "WiFi Marketing is for brand accounts." as const };
  if ((await currentWorkspaceRole()) === "viewer") return { error: "Your role can view WiFi Marketing but not change it. Ask a workspace admin for editor access." as const };
  return { profile, supabase: await createClient() };
}
const refresh = () => {
  revalidatePath(WIFI_BASE, "layout");
  if (process.env.NODE_ENV !== "production") revalidatePath(DEMO_PREFIX, "layout");
};
const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const missingTable = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? ""));
const dbError = (e: { code?: string; message?: string } | null, fallback: string) =>
  missingTable(e) ? setupPending("WiFi Marketing needs migration 0087_wifi_marketing.sql. Run it in Supabase, then try again.") : fallback;

// ---------------------------------------------------------------------------
// Stores
// ---------------------------------------------------------------------------

export interface OutletInput {
  id?: string;
  name: string;
  city: string;
  ssid: string;
  wifi_password: string;
  router: string;
  active?: boolean;
}

export async function saveWifiOutlet(input: OutletInput): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const name = str(input.name, 80), ssid = str(input.ssid, 32), pass = str(input.wifi_password, 63), city = str(input.city, 60);
  const router = ROUTERS.includes(input.router) ? input.router : "Other";
  if (!name) return { ok: false, error: "Give the store a name." };
  if (!ssid) return { ok: false, error: "Enter the store's WiFi name." };
  if (pass && pass.length < 8) return { ok: false, error: "A WiFi password needs at least 8 characters." };

  const { data: mine } = await c.supabase.from("wifi_outlets").select("id, name, ssid").eq("brand_id", c.profile.id);
  const clash = (mine ?? []).find((o) => o.id !== input.id && o.ssid.toLowerCase() === ssid.toLowerCase());
  if (clash) return { ok: false, error: `"${ssid}" is already the WiFi name at ${clash.name}. Give this store its own WiFi name so its QR is different.` };

  const row = { name, city: city || null, ssid, wifi_password: pass || null, router, ...(input.active === undefined ? {} : { active: !!input.active }) };
  if (input.id) {
    const { error } = await c.supabase.from("wifi_outlets").update(row).eq("id", input.id).eq("brand_id", c.profile.id);
    if (error) return { ok: false, error: dbError(error, "Couldn't save the store. Please try again.") };
    refresh();
    return { ok: true, message: "Store saved", id: input.id };
  }
  // A new store gets its own code, e.g. "MW-4821". Codes are unique across BrandGills.
  const prefix = storeCodePrefix(name);
  for (let tries = 0; tries < 8; tries++) {
    const code = `${prefix}-${1000 + Math.floor(Math.random() * 9000)}`;
    const { data, error } = await c.supabase.from("wifi_outlets").insert({ brand_id: c.profile.id, code, ...row }).select("id").single();
    if (!error) {
      refresh();
      return { ok: true, message: `${name} added. Print its QR poster.`, id: data.id };
    }
    if (error.code !== "23505" || /ssid/i.test(error.message)) return { ok: false, error: dbError(error, "Couldn't add the store. Please try again.") };
  }
  return { ok: false, error: "Couldn't make a store code. Please try again." };
}

export async function deleteWifiOutlet(id: string): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const { error } = await c.supabase.from("wifi_outlets").delete().eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: dbError(error, "Couldn't remove the store.") };
  refresh();
  return { ok: true, message: "Store removed. Its visits stay in your reports." };
}

// ---------------------------------------------------------------------------
// Login page
// ---------------------------------------------------------------------------

export async function saveWifiSettings(input: WifiSettings): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const fields = cleanFields(input.fields);
  const after = AFTER_CONNECT.some((a) => a.value === input.after_connect) ? input.after_connect : "nothing";
  let afterUrl = str(input.after_url, 300) || null;
  if (afterUrl && !/^https?:\/\//i.test(afterUrl)) afterUrl = `https://${afterUrl}`;
  if (afterUrl) {
    try {
      new URL(afterUrl);
    } catch {
      return { ok: false, error: "The link after connecting doesn't look right." };
    }
  }
  const row = {
    brand_id: c.profile.id,
    fields,
    welcome_title: str(input.welcome_title, 80) || null,
    welcome_text: str(input.welcome_text, 240) || null,
    session_hours: SESSION_CHOICES.includes(input.session_hours) ? input.session_hours : 2,
    remember_days: REMEMBER_CHOICES.includes(input.remember_days) ? input.remember_days : 30,
    after_connect: after,
    after_url: after === "nothing" ? null : afterUrl,
    updated_at: new Date().toISOString(),
  };
  const { error } = await c.supabase.from("wifi_settings").upsert(row, { onConflict: "brand_id" });
  if (error) return { ok: false, error: dbError(error, "Couldn't save the login page.") };
  refresh();
  return { ok: true, message: "Login page saved. Guests see it at every store." };
}

// ---------------------------------------------------------------------------
// Offers
// ---------------------------------------------------------------------------

export interface OfferInput {
  name: string;
  trigger: OfferTrigger;
  trigger_n: number | null;
  channel: OfferChannel;
  message: string;
}

export async function createWifiOffer(input: OfferInput): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const name = str(input.name, 80), message = str(input.message, 1000);
  const trig = OFFER_TRIGGERS.find((t) => t.value === input.trigger);
  if (!name) return { ok: false, error: "Give the offer a name." };
  if (!trig) return { ok: false, error: "Choose when the offer goes out." };
  if (!OFFER_CHANNELS.some((ch) => ch.value === input.channel)) return { ok: false, error: "Choose how the offer is sent." };
  if (!message) return { ok: false, error: "Write the offer message." };
  const n = trig.needsN ? Math.round(Number(input.trigger_n)) : null;
  if (trig.needsN && (!n || n < 1 || n > 365)) return { ok: false, error: trig.needsN === "days" ? "Enter the number of days (1 to 365)." : "Enter which visit (1 to 365)." };
  const { error } = await c.supabase.from("wifi_offers").insert({ brand_id: c.profile.id, name, trigger: trig.value, trigger_n: n, channel: input.channel, message });
  if (error) return { ok: false, error: dbError(error, "Couldn't create the offer.") };
  refresh();
  return { ok: true, message: `${name} created` };
}

export async function setWifiOfferActive(id: string, active: boolean): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const { error } = await c.supabase.from("wifi_offers").update({ active }).eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: dbError(error, "Couldn't change the offer.") };
  refresh();
  return { ok: true, message: active ? "Offer is on" : "Offer paused" };
}

export async function deleteWifiOffer(id: string): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const { error } = await c.supabase.from("wifi_offers").delete().eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: dbError(error, "Couldn't delete the offer.") };
  refresh();
  return { ok: true, message: "Offer deleted" };
}

// ---------------------------------------------------------------------------
// Calendar reminders
// ---------------------------------------------------------------------------

export async function addWifiReminder(onDate: string, note: string): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const text = str(note, 200);
  if (!text) return { ok: false, error: "Write the reminder." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(onDate) || Number.isNaN(Date.parse(onDate))) return { ok: false, error: "Pick a date." };
  const { error } = await c.supabase.from("wifi_reminders").insert({ brand_id: c.profile.id, on_date: onDate, note: text });
  if (error) return { ok: false, error: dbError(error, "Couldn't add the reminder.") };
  refresh();
  return { ok: true, message: "Reminder added" };
}

export async function deleteWifiReminder(id: string): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const { error } = await c.supabase.from("wifi_reminders").delete().eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: dbError(error, "Couldn't delete the reminder.") };
  refresh();
  return { ok: true, message: "Reminder deleted" };
}

// ---------------------------------------------------------------------------
// Guests
// ---------------------------------------------------------------------------

/** A guest asked for their data to be removed: details and answers go, visit counts stay without a name. */
export async function deleteWifiGuest(id: string): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const { error } = await c.supabase.from("wifi_guests").delete().eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: dbError(error, "Couldn't delete this guest's data.") };
  refresh();
  return { ok: true, message: "The guest's data was deleted" };
}

export async function getWifiGuestVisits(guestId: string): Promise<{ created_at: string; outlet_id: string | null }[]> {
  if (await isDemo()) return demoGuestVisits(String(guestId));
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const { data } = await supabase.from("wifi_visits").select("created_at, outlet_id").eq("brand_id", profile.id).eq("guest_id", guestId).order("created_at", { ascending: false }).limit(20);
  return data ?? [];
}

// ---------------------------------------------------------------------------
// Upgrades (migration 0091)
// ---------------------------------------------------------------------------

const upgradesError = (e: { code?: string; message?: string } | null, fallback: string) =>
  e && (missingTable(e) || e.code === "42703" || e.code === "PGRST204" || /column .* does not exist/i.test(e.message ?? ""))
    ? setupPending("This needs migration 0091_wifi_upgrades.sql. Run it in Supabase, then try again.")
    : fallback;

/** The brand's own labels and note on a guest. */
export async function saveWifiGuestMeta(id: string, input: { tags: string[]; note: string }): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const tags = Array.from(new Set((input.tags ?? []).map((t) => str(t, 30)).filter(Boolean))).slice(0, 12);
  const note = str(input.note, 500) || null;
  const { error } = await c.supabase.from("wifi_guests").update({ tags, note }).eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: upgradesError(error, "Couldn't save. Please try again.") };
  refresh();
  return { ok: true, message: "Saved" };
}

/** Adds a tag to (or removes it from) many guests at once: the guests ticked on the Customers page. */
/** Customers → tick guests → Archive / Restore. */
export async function archiveWifiGuests(input: { guestIds: string[]; restore?: boolean }): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const ids = Array.from(new Set((input.guestIds ?? []).map(String))).slice(0, 5000);
  if (!ids.length) return { ok: false, error: "Tick at least one guest." };
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await c.supabase
      .from("wifi_guests")
      .update({ archived_at: input.restore ? null : new Date().toISOString() })
      .eq("brand_id", c.profile.id)
      .in("id", ids.slice(i, i + 200));
    if (error && /archived_at/.test(error.message ?? "")) return { ok: false, error: setupPending("Archiving needs migration 0107_wifi_guest_archive.sql. Run it in Supabase, then try again.") };
    if (error) return { ok: false, error: upgradesError(error, "Couldn't update the guests.") };
  }
  refresh();
  return { ok: true, message: `${ids.length} guest${ids.length === 1 ? "" : "s"} ${input.restore ? "restored" : "archived"}` };
}

export async function tagWifiGuests(input: { guestIds: string[]; tag: string; remove?: boolean }): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const tag = str(input.tag, 30);
  if (!tag) return { ok: false, error: "Type a tag name." };
  const ids = Array.from(new Set((input.guestIds ?? []).map(String))).slice(0, 5000);
  if (!ids.length) return { ok: false, error: "Tick at least one guest." };
  const rows: { id: string; tags: string[] | null }[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await c.supabase.from("wifi_guests").select("id, tags").eq("brand_id", c.profile.id).in("id", ids.slice(i, i + 200));
    if (error) return { ok: false, error: upgradesError(error, "Couldn't load the guests.") };
    rows.push(...((data ?? []) as { id: string; tags: string[] | null }[]));
  }
  let changed = 0;
  for (const r of rows) {
    const has = (r.tags ?? []).includes(tag);
    if (input.remove ? !has : has) continue;
    if (!input.remove && (r.tags ?? []).length >= 12) continue;
    const next = input.remove ? (r.tags ?? []).filter((t) => t !== tag) : [...(r.tags ?? []), tag];
    const { error } = await c.supabase.from("wifi_guests").update({ tags: next }).eq("id", r.id).eq("brand_id", c.profile.id);
    if (error) return { ok: false, error: upgradesError(error, "Couldn't save the tags.") };
    changed++;
  }
  refresh();
  return { ok: true, message: input.remove ? `"${tag}" removed from ${changed} guest${changed === 1 ? "" : "s"}` : `"${tag}" added to ${changed} guest${changed === 1 ? "" : "s"}` };
}

export interface SegmentInput {
  name: string;
  min_visits: number;
  away_days: number;
  outlet_id: string | null;
  consent_only: boolean;
  /** A group saved from the Customers filters (migration 0098). */
  filters?: GuestFilter | null;
}

export async function saveWifiSegment(input: SegmentInput): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const name = str(input.name, 60);
  const min = Math.round(Number(input.min_visits));
  const away = Math.round(Number(input.away_days) || 0);
  if (!name) return { ok: false, error: "Give the group a name." };
  if (!Number.isFinite(min) || min < 1 || min > 1000) return { ok: false, error: "Visits must be between 1 and 1000." };
  if (away < 0 || away > 3650) return { ok: false, error: "Days away must be between 0 and 3650." };
  let outletId: string | null = input.outlet_id || null;
  if (outletId) {
    const { data } = await c.supabase.from("wifi_outlets").select("id").eq("id", outletId).eq("brand_id", c.profile.id).maybeSingle();
    if (!data) outletId = null;
  }
  const filters = input.filters ? cleanFilter(input.filters) : null;
  const row: Record<string, unknown> = { brand_id: c.profile.id, name, min_visits: min, away_days: away, outlet_id: outletId, consent_only: !!input.consent_only };
  if (filters && !filterIsEmpty(filters)) row.filters = filters;
  const { data, error } = await c.supabase.from("wifi_segments").insert(row).select("id").single();
  if (error && row.filters && /filters/.test(error.message ?? "")) return { ok: false, error: setupPending("Saving filters as a group needs migration 0098_wifi_filters.sql. Run it in Supabase, then try again.") };
  if (error) return { ok: false, error: upgradesError(error, "Couldn't save the group.") };
  refresh();
  return { ok: true, message: `"${name}" saved`, id: data.id };
}

export async function deleteWifiSegment(id: string): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const { error } = await c.supabase.from("wifi_segments").delete().eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: upgradesError(error, "Couldn't remove the group.") };
  refresh();
  return { ok: true, message: "Group removed" };
}

const CODE_CHARS = "ABCDEFGHJKMNPQRTUVWXYZ2346789";
const offerCode = (key: string) => {
  const head = (/^[a-z]+$/.test(key) ? key : "offer").toUpperCase().slice(0, 6);
  return `${head}-${Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("")}`;
};
/** Guests who got the same offer this many days ago or less are skipped when asked. */
const DUPLICATE_DAYS = 30;

/**
 * Sends an offer to guests: each guest who allowed offers gets their own code,
 * saved under the brand so the store can see who used it.
 */
export async function sendWifiOffer(input: { guestIds: string[]; offerKey: string; skipDuplicates: boolean }): Promise<WifiResult & { sent?: number }> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const ids = Array.from(new Set((input.guestIds ?? []).filter((x) => typeof x === "string"))).slice(0, 5000);
  if (!ids.length) return { ok: false, error: "Nobody to send to." };
  const brand = c.profile.business_name || c.profile.full_name || "our store";
  const { data: own } = await c.supabase.from("wifi_offers").select("id, name, message").eq("brand_id", c.profile.id);
  const offer = quickOffers(brand, (own ?? []) as { id: string; name: string; message: string }[]).find((o) => o.key === input.offerKey);
  if (!offer) return { ok: false, error: "Choose an offer." };

  const guests: { id: string; name: string | null; consent_offers: boolean }[] = [];
  for (let i = 0; i < ids.length; i += 500) {
    const { data } = await c.supabase.from("wifi_guests").select("id, name, consent_offers").eq("brand_id", c.profile.id).in("id", ids.slice(i, i + 500));
    guests.push(...((data ?? []) as typeof guests));
  }
  let list = guests.filter((g) => g.consent_offers);
  if (input.skipDuplicates && list.length) {
    const since = new Date(Date.now() - DUPLICATE_DAYS * 86400000).toISOString();
    const had = new Set<string>();
    for (let i = 0; i < list.length; i += 500) {
      const { data, error } = await c.supabase
        .from("wifi_offer_sends")
        .select("guest_id")
        .eq("brand_id", c.profile.id)
        .eq("offer_key", offer.key)
        .gte("created_at", since)
        .in("guest_id", list.slice(i, i + 500).map((g) => g.id));
      if (error) return { ok: false, error: upgradesError(error, "Couldn't send the offer.") };
      for (const r of data ?? []) had.add(r.guest_id as string);
    }
    list = list.filter((g) => !had.has(g.id));
  }
  if (!list.length) return { ok: false, error: "Everyone here already has this offer, or didn't allow offers." };

  let sent = 0;
  for (let i = 0; i < list.length; i += 200) {
    let rows = list.slice(i, i + 200).map((g) => ({ brand_id: c.profile.id, guest_id: g.id, offer_key: offer.key, offer_name: offer.name, message: fillMessage(offer.message, g.name), code: offerCode(offer.key) }));
    for (let tries = 0; tries < 4 && rows.length; tries++) {
      const { error } = await c.supabase.from("wifi_offer_sends").insert(rows);
      if (!error) {
        sent += rows.length;
        rows = [];
        break;
      }
      if (error.code !== "23505") return { ok: false, error: upgradesError(error, "Couldn't send the offer.") };
      // A code was already taken: make new codes and try again.
      rows = rows.map((r) => ({ ...r, code: offerCode(offer.key) }));
    }
  }
  refresh();
  return { ok: true, sent, message: `"${offer.name}" sent to ${sent} guest${sent === 1 ? "" : "s"}` };
}

/** The guest showed their code at the store (or that is undone). */
export async function markWifiSendUsed(id: string, used: boolean): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const { error } = await c.supabase
    .from("wifi_offer_sends")
    .update({ status: used ? "used" : "queued", used_at: used ? new Date().toISOString() : null })
    .eq("id", id)
    .eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: upgradesError(error, "Couldn't update the code.") };
  refresh();
  return { ok: true, message: used ? "Marked as used" : "Marked as not used" };
}

/** Checks a code typed at the counter and marks it used. */
export async function redeemWifiCode(raw: string): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const code = str(raw, 24).toUpperCase().replace(/\s+/g, "");
  if (code.length < 4) return { ok: false, error: "Type the code the guest shows you." };
  const { data, error } = await c.supabase.from("wifi_offer_sends").select("id, offer_name, status, used_at").eq("brand_id", c.profile.id).eq("code", code).maybeSingle();
  if (error) return { ok: false, error: upgradesError(error, "Couldn't check the code.") };
  if (!data) return { ok: false, error: `No offer has the code ${code}.` };
  if (data.status === "used")
    return { ok: false, error: `${code} was already used${data.used_at ? ` on ${new Date(data.used_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}.` };
  const { error: e2 } = await c.supabase.from("wifi_offer_sends").update({ status: "used", used_at: new Date().toISOString() }).eq("id", data.id).eq("brand_id", c.profile.id);
  if (e2) return { ok: false, error: upgradesError(e2, "Couldn't update the code.") };
  refresh();
  return { ok: true, message: `${code} is valid: "${data.offer_name}". Marked as used.` };
}

/** Router chosen and setup steps ticked in the setup guide. */
export async function saveWifiOutletSetup(id: string, router: string, steps: number): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const r = ROUTERS.includes(router) ? router : "Other";
  const n = Math.max(0, Math.min(4, Math.round(Number(steps) || 0)));
  const { error } = await c.supabase.from("wifi_outlets").update({ router: r, setup_steps: n }).eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: upgradesError(error, "Couldn't save the setup.") };
  refresh();
  return { ok: true, message: `Setup saved: ${n} of 4 steps done` };
}

/** Has a guest logged in at this store since the setup check started? */
export async function checkWifiOutletLogin(id: string, sinceIso: string): Promise<{ found: boolean; at?: string }> {
  // Demo: the router test "finds" a login, so the setup guide can be walked to the end.
  if (await isDemo()) return { found: true, at: new Date().toISOString() };
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const since = Number.isNaN(Date.parse(sinceIso)) ? new Date(Date.now() - 600000).toISOString() : sinceIso;
  const { data } = await supabase
    .from("wifi_visits")
    .select("created_at")
    .eq("brand_id", profile.id)
    .eq("outlet_id", id)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1);
  return data?.[0] ? { found: true, at: data[0].created_at as string } : { found: false };
}

export async function saveWifiOutletPoster(id: string, design: unknown): Promise<WifiResult> {
  const c = await ctx();
  if ("error" in c) return { ok: false, error: c.error! };
  const poster = cleanPoster(design);
  if (!poster) return { ok: false, error: "Nothing to save." };
  const { error } = await c.supabase.from("wifi_outlets").update({ poster }).eq("id", id).eq("brand_id", c.profile.id);
  if (error) return { ok: false, error: upgradesError(error, "Couldn't save the poster.") };
  refresh();
  return { ok: true, message: "Poster design saved" };
}
