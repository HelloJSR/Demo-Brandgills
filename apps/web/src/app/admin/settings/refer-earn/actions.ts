"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { invalidatePlatformSettings } from "@/lib/platform-settings";
import { logAdminAction } from "@/lib/admin/audit";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import { mergePlatformSettings, type PlatformSettings } from "@brandgills/shared";

// Admin → Platform Settings → Refer & Earn.

type Refer = PlatformSettings["creator_refer"];
export type ReferResult = { ok: true; message: string } | { ok: false; error: string };

const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : "");
function cleanUrl(raw: string): string | null {
  let url = raw.trim().slice(0, 500);
  if (!url) return "";
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  try {
    const u = new URL(url);
    return u.hostname.includes(".") ? u.toString() : null;
  } catch {
    return null;
  }
}

export async function saveCreatorRefer(input: Refer): Promise<ReferResult> {
  const admin = await requireRole("admin");
  const url = cleanUrl(String(input.url ?? ""));
  if (url === null) return { ok: false, error: "The landing page link doesn't look right." };
  if (input.enabled && !url) return { ok: false, error: "Add the landing page link, or switch the tab off." };
  const starts = day(input.starts_on), ends = day(input.ends_on);
  if (starts && ends && ends < starts) return { ok: false, error: "The end date must be after the start date." };
  const value = Math.max(0, Number(input.reward_value) || 0);
  if (input.enabled && value <= 0) return { ok: false, error: "Set the reward for each friend." };
  const banner = String(input.banner_url ?? "");
  const next: Refer = {
    enabled: !!input.enabled,
    url,
    title: str(input.title, 60) || "Refer & Earn",
    text: str(input.text, 400),
    reward_type: input.reward_type === "cash" || input.reward_type === "days" ? input.reward_type : "credits",
    reward_value: Math.round(value * 100) / 100,
    friend_value: Math.max(0, Number(input.friend_value) || 0),
    max_referrals: Math.min(1000, Math.max(1, Math.round(Number(input.max_referrals) || 1))),
    reward_when: input.reward_when === "paid" ? "paid" : "signup",
    starts_on: starts,
    ends_on: ends,
    msg_whatsapp: str(input.msg_whatsapp, 600),
    msg_instagram: str(input.msg_instagram, 600),
    msg_email_subject: str(input.msg_email_subject, 120),
    banner_url: /^https:\/\//.test(banner) ? banner.slice(0, 500) : "",
    show_qr: input.show_qr !== false,
    audience: input.audience === "verified" ? "verified" : "all",
    countries: Array.from(new Set((input.countries ?? []).map((c) => String(c).toUpperCase()).filter((c) => COUNTRY_OPTIONS.some((o) => o.code === c)))).slice(0, 60),
  };
  const supabase = await createClient();
  const { data: row } = await supabase.from("platform_settings").select("settings").eq("id", true).maybeSingle();
  // Keeps keys saved outside PlatformSettings (e.g. follower_tiers, Admin → Influencer Tiers).
  const current = { ...((row?.settings ?? {}) as Record<string, unknown>), ...mergePlatformSettings(row?.settings) };
  const { error } = await supabase.from("platform_settings").upsert({ id: true, settings: { ...current, creator_refer: next }, updated_at: new Date().toISOString(), updated_by: admin.id });
  if (error) return { ok: false, error: error.message };
  invalidatePlatformSettings();
  await logAdminAction(admin.id, "settings.creator_refer", { entityType: "platform_settings", entityId: "creator_refer", metadata: { before: current.creator_refer, after: next } });
  revalidatePath("/admin/settings", "layout");
  revalidatePath("/creator", "layout");
  return { ok: true, message: "Refer & Earn saved" };
}

export interface LinkCheck {
  ok: boolean;
  status?: number;
  host?: string;
  title?: string;
  description?: string;
  image?: string;
  error?: string;
}

/** Opens the landing page from the server and reads its title, description and preview image. */
export async function checkReferLink(raw: string): Promise<LinkCheck> {
  await requireRole("admin");
  const url = cleanUrl(raw);
  if (!url) return { ok: false, error: "Not a link" };
  const u = new URL(url);
  // Only public websites: never this server, the local network or bare IP addresses.
  if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|169\.254\.)/.test(u.hostname) || /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname) || u.hostname.endsWith(".local") || u.hostname.includes(":")) {
    return { ok: false, host: u.hostname, error: "Use a public website link" };
  }
  try {
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(8000), headers: { "user-agent": "BrandGills link check", accept: "text/html" } });
    if (!res.ok) return { ok: false, status: res.status, host: u.hostname, error: `The page answers with error ${res.status}` };
    const html = (await res.text()).slice(0, 200000);
    const meta = (name: string) =>
      html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']+)["']`, "i"))?.[1] ??
      html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${name}["']`, "i"))?.[1];
    const decode = (s?: string) => s?.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
    const title = decode(meta("og:title") ?? html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]);
    let image = decode(meta("og:image"));
    if (image) {
      try {
        image = new URL(image, res.url).toString();
      } catch {
        image = undefined;
      }
    }
    return { ok: true, status: res.status, host: new URL(res.url).hostname, title: title?.slice(0, 120), description: decode(meta("og:description") ?? meta("description"))?.slice(0, 200), image: image?.startsWith("https://") ? image : undefined };
  } catch {
    return { ok: false, host: u.hostname, error: "The page didn't open (no answer)" };
  }
}

const MAX_BANNER = 3 * 1024 * 1024;
export async function uploadReferBanner(fd: FormData): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  await requireRole("admin");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Pick an image." };
  if (!file.type.startsWith("image/")) return { ok: false, error: "The banner must be an image." };
  if (file.size > MAX_BANNER) return { ok: false, error: "The banner must be under 3MB." };
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `platform/refer-banner-${Date.now()}.${ext}`;
  const storage = createAdminClient().storage.from("campaign-media");
  const { error } = await storage.upload(path, file, { contentType: file.type, upsert: true });
  if (error) return { ok: false, error: `Couldn't upload the banner: ${error.message}` };
  return { ok: true, url: storage.getPublicUrl(path).data.publicUrl };
}

/** Money / free days are given outside BrandGills' credits: the admin marks them done. */
export async function markReferralGiven(id: string): Promise<ReferResult> {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const { error } = await supabase.from("creator_referrals").update({ status: "rewarded", rewarded_at: new Date().toISOString() }).eq("id", id).eq("status", "pending");
  if (error) return { ok: false, error: error.message };
  await logAdminAction(admin.id, "creator_referral.rewarded", { entityType: "creator_referral", entityId: id });
  revalidatePath("/admin/settings/refer-earn");
  return { ok: true, message: "Marked as given" };
}
