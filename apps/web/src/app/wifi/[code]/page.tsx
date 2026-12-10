import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { DIAL_CODES } from "@/lib/currency";
import { STORE_CODE_RE, cleanFields, type WifiSettings } from "@/lib/wifi/types";
import { WifiPortal } from "@/components/wifi/WifiPortal";
import "../../wifi-portal.css";

// The page a guest's phone opens after joining a store's WiFi: the brand's
// short form, then "You're online". The router sends guests here (each store's
// router has this store's link), so the visit is saved under the right store.

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Free WiFi", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b0b0e" };

type Search = Record<string, string | string[] | undefined>;

// Routers pass the page the guest was trying to open under different names.
function continueUrl(sp: Search): string | null {
  for (const k of ["redirect", "redirectUrl", "dst", "url", "continue", "orig_url"]) {
    const v = sp[k];
    const s = Array.isArray(v) ? v[0] : v;
    if (s && /^https?:\/\//i.test(s)) return s;
  }
  return null;
}

async function load(code: string) {
  if (!STORE_CODE_RE.test(code)) return null;
  const admin = createAdminClient();
  const { data: outlet } = await admin.from("wifi_outlets").select("id, brand_id, name, ssid, active").eq("code", code).maybeSingle();
  if (!outlet || !outlet.active) return null;
  const [{ data: brand }, { data: bp }, { data: st }] = await Promise.all([
    admin.from("profiles").select("id, business_name, full_name, country, status").eq("id", outlet.brand_id).maybeSingle(),
    admin.from("brand_profiles").select("*").eq("profile_id", outlet.brand_id).maybeSingle(),
    admin.from("wifi_settings").select("*").eq("brand_id", outlet.brand_id).maybeSingle(),
  ]);
  if (!brand || brand.status === "suspended") return null;
  const settings: WifiSettings = {
    fields: cleanFields(st?.fields?.length ? st.fields : undefined),
    welcome_title: st?.welcome_title ?? null,
    welcome_text: st?.welcome_text ?? null,
    session_hours: st?.session_hours ?? 2,
    remember_days: st?.remember_days ?? 30,
    after_connect: st?.after_connect ?? "nothing",
    after_url: st?.after_url ?? null,
  };
  const links = (bp?.social_links ?? {}) as Record<string, string>;
  const afterLink =
    settings.after_url ||
    (settings.after_connect === "google_review" ? (bp?.google_review_url as string | null) : settings.after_connect === "instagram" ? links.instagram : settings.after_connect === "website" ? (bp?.website as string | null) : null) ||
    null;

  const remembered = (await cookies()).get(`bgw_${outlet.brand_id}`)?.value;
  let known: { firstName: string } | null = null;
  if (remembered && settings.remember_days > 0) {
    const { data: g } = await admin.from("wifi_guests").select("name").eq("id", remembered).eq("brand_id", outlet.brand_id).maybeSingle();
    if (g) known = { firstName: (g.name ?? "").split(/\s+/)[0] || "" };
  }
  return {
    brandName: brand.business_name || brand.full_name || "Free WiFi",
    logoUrl: (bp?.logo_url as string | null) ?? null,
    storeName: outlet.name,
    ssid: outlet.ssid,
    dial: DIAL_CODES[brand.country ?? ""] ?? "",
    settings,
    afterLink: afterLink && /^https?:\/\//i.test(afterLink) ? afterLink : afterLink ? `https://${afterLink}` : null,
    known,
  };
}

export default async function WifiLoginPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Search> }) {
  const [{ code }, sp] = await Promise.all([params, searchParams]);
  const data = await load(code.toUpperCase());
  if (!data) {
    return (
      <main className="wp-page">
        <div className="wp-card wp-center">
          <h1>WiFi login unavailable</h1>
          <p>This store&apos;s WiFi login page isn&apos;t active right now. Please ask the staff for help.</p>
        </div>
        <footer className="wp-foot">Powered by BrandGills</footer>
      </main>
    );
  }
  return <WifiPortal code={code.toUpperCase()} {...data} continueUrl={continueUrl(sp)} />;
}
