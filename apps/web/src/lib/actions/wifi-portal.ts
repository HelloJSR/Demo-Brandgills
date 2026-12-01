"use server";

import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { DIAL_CODES } from "@/lib/currency";
import { STORE_CODE_RE, cleanBirthday, cleanFields, type WifiField } from "@/lib/wifi/types";
import { loyaltyWifiVisit } from "@/lib/loyalty/wifi-visit";

// The public WiFi login page (/wifi/<store code>). Guests are not signed in,
// so this runs with the service role and checks everything itself.

export type PortalResult = { ok: true; firstName: string; visits: number; returning: boolean } | { ok: false; error: string; field?: string };

const guestCookie = (brandId: string) => `bgw_${brandId}`;
/** Logging in again at the same store within this time doesn't count as a new visit. */
const SAME_VISIT_MS = 10 * 60 * 1000;

async function storeFor(code: string) {
  if (!STORE_CODE_RE.test(code)) return null;
  const admin = createAdminClient();
  const { data: outlet } = await admin.from("wifi_outlets").select("id, brand_id, name, active").eq("code", code).maybeSingle();
  if (!outlet || !outlet.active) return null;
  const [{ data: brand }, { data: settings }] = await Promise.all([
    admin.from("profiles").select("id, country, status").eq("id", outlet.brand_id).maybeSingle(),
    admin.from("wifi_settings").select("fields, remember_days").eq("brand_id", outlet.brand_id).maybeSingle(),
  ]);
  if (!brand || brand.status === "suspended" || brand.status === "deleted") return null;
  return { admin, outlet, brand, fields: cleanFields(settings?.fields?.length ? settings.fields : undefined), rememberDays: settings?.remember_days ?? 30 };
}

/** Digits with the country code: "050 123 4567" in the UAE → "971501234567". */
function fullMobile(raw: string, country: string | null): string | null {
  let d = raw.replace(/\D/g, "");
  const dial = (DIAL_CODES[country ?? ""] ?? "").replace(/\D/g, "");
  if (raw.trim().startsWith("+") || raw.trim().startsWith("00")) d = d.replace(/^00/, "");
  else if (dial && !d.startsWith(dial)) d = dial + d.replace(/^0+/, "");
  return /^[1-9][0-9]{7,14}$/.test(d) ? d : null;
}

async function recordVisit(s: NonNullable<Awaited<ReturnType<typeof storeFor>>>, guestId: string, returning: boolean, skipped: boolean) {
  const { data: last } = await s.admin.from("wifi_visits").select("created_at, outlet_id").eq("guest_id", guestId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (last && last.outlet_id === s.outlet.id && Date.now() - new Date(last.created_at).getTime() < SAME_VISIT_MS) return false;
  await s.admin.from("wifi_visits").insert({ brand_id: s.outlet.brand_id, guest_id: guestId, outlet_id: s.outlet.id, is_returning: returning, form_skipped: skipped });
  return true;
}

async function remember(brandId: string, guestId: string, days: number) {
  const jar = await cookies();
  if (days > 0) jar.set(guestCookie(brandId), guestId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: days * 86400, path: "/wifi" });
  else jar.delete(guestCookie(brandId));
}

export async function submitWifiLogin(code: string, values: Record<string, string | string[]>, consentOffers: boolean, termsOk: boolean): Promise<PortalResult> {
  const s = await storeFor(code);
  if (!s) return { ok: false, error: "This WiFi login page isn't active. Ask the staff for help." };
  if (!termsOk) return { ok: false, error: "Please accept the WiFi terms to connect.", field: "terms" };

  const val = (f: WifiField) => {
    const v = values[f.id];
    return Array.isArray(v) ? v.map((x) => String(x).trim().slice(0, 60)).filter(Boolean).slice(0, 12).join(", ") : String(v ?? "").trim().slice(0, f.type === "long" ? 500 : 120);
  };
  const shown = s.fields.filter((f) => f.mode !== "Off");
  for (const f of shown) {
    if (f.mode === "Required" && !val(f)) return { ok: false, error: `Please fill in "${f.label}".`, field: f.id };
    const v = val(f);
    if (!v) continue;
    if (f.id === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { ok: false, error: "That e-mail doesn't look right.", field: f.id };
    if (f.id === "birthday" && !cleanBirthday(v)) return { ok: false, error: "Write your birthday as day / month, e.g. 16/11.", field: f.id };
    if (f.type === "number" && Number.isNaN(Number(v))) return { ok: false, error: `"${f.label}" needs a number.`, field: f.id };
    if ((f.type === "dropdown" || f.type === "choice") && !(f.options ?? []).includes(v)) return { ok: false, error: `Choose an answer for "${f.label}".`, field: f.id };
  }
  const mobileField = shown.find((f) => f.id === "mobile")!;
  const mobile = fullMobile(val(mobileField), s.brand.country);
  if (!mobile) return { ok: false, error: "Enter your mobile number.", field: "mobile" };

  const get = (id: string) => (shown.some((f) => f.id === id) ? val(shown.find((f) => f.id === id)!) : "");
  const answers: Record<string, { label: string; value: string }> = {};
  for (const f of shown.filter((x) => !x.builtin)) {
    const v = val(f);
    if (v) answers[f.id] = { label: f.label, value: v };
  }

  const { data: existing } = await s.admin.from("wifi_guests").select("id, name, email, birthday, answers, visits").eq("brand_id", s.outlet.brand_id).eq("mobile", mobile).maybeSingle();
  const now = new Date().toISOString();
  const name = get("name") || existing?.name || null;
  let guestId: string;
  let visits: number;
  if (existing) {
    guestId = existing.id;
    visits = existing.visits;
    const { error } = await s.admin
      .from("wifi_guests")
      .update({
        name,
        email: get("email") || existing.email,
        birthday: cleanBirthday(get("birthday")) ?? existing.birthday,
        answers: { ...((existing.answers as Record<string, unknown>) ?? {}), ...answers },
        consent_offers: consentOffers,
        last_outlet_id: s.outlet.id,
      })
      .eq("id", existing.id);
    if (error) return { ok: false, error: "Something went wrong. Please try again." };
  } else {
    const { data, error } = await s.admin
      .from("wifi_guests")
      .insert({
        brand_id: s.outlet.brand_id,
        mobile,
        name,
        email: get("email") || null,
        birthday: cleanBirthday(get("birthday")),
        answers,
        consent_offers: consentOffers,
        visits: 0,
        first_outlet_id: s.outlet.id,
        last_outlet_id: s.outlet.id,
        first_seen: now,
        last_seen: now,
      })
      .select("id")
      .single();
    if (error || !data) return { ok: false, error: "Something went wrong. Please try again." };
    guestId = data.id;
    visits = 0;
  }
  if (await recordVisit(s, guestId, !!existing, false)) {
    visits += 1;
    await s.admin.from("wifi_guests").update({ visits, last_seen: now, last_outlet_id: s.outlet.id }).eq("id", guestId);
    await loyaltyWifiVisit(s.admin, s.outlet.brand_id, { mobile, name, birthday: cleanBirthday(get("birthday")) ?? existing?.birthday ?? null }, s.outlet.id);
  }
  await remember(s.outlet.brand_id, guestId, s.rememberDays);
  return { ok: true, firstName: (name ?? "").split(/\s+/)[0] || "", visits: Math.max(visits, 1), returning: !!existing };
}

/** A remembered guest taps Connect: the visit is saved without the form. */
export async function wifiQuickConnect(code: string): Promise<PortalResult> {
  const s = await storeFor(code);
  if (!s) return { ok: false, error: "This WiFi login page isn't active. Ask the staff for help." };
  const id = (await cookies()).get(guestCookie(s.outlet.brand_id))?.value;
  if (!id) return { ok: false, error: "Please fill in the form to connect." };
  const { data: g } = await s.admin.from("wifi_guests").select("id, name, visits, mobile, birthday").eq("id", id).eq("brand_id", s.outlet.brand_id).maybeSingle();
  if (!g) return { ok: false, error: "Please fill in the form to connect." };
  let visits = g.visits;
  if (await recordVisit(s, g.id, true, true)) {
    visits += 1;
    await s.admin.from("wifi_guests").update({ visits, last_seen: new Date().toISOString(), last_outlet_id: s.outlet.id }).eq("id", g.id);
    await loyaltyWifiVisit(s.admin, s.outlet.brand_id, { mobile: g.mobile, name: g.name, birthday: g.birthday }, s.outlet.id);
  }
  return { ok: true, firstName: (g.name ?? "").split(/\s+/)[0] || "", visits, returning: true };
}

/** "Not you?": forget the remembered guest on this phone. */
export async function wifiForgetMe(code: string): Promise<void> {
  const s = await storeFor(code);
  if (s) (await cookies()).delete({ name: guestCookie(s.outlet.brand_id), path: "/wifi" });
}
