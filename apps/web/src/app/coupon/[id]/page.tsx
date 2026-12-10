import type { Metadata, Viewport } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { couponDesc, couponValue, type Coupon } from "@/lib/loyalty/types";
import "../../wifi-portal.css";

// What a customer sees after scanning a coupon poster or story: the offer, the
// code to show at the counter, and where and until when it works.

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Offer", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b0b0e" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export default async function CouponPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const admin = createAdminClient();
  const { data } = UUID.test(id)
    ? await admin.from("loyalty_coupons").select("id, brand_id, name, type, value, product, min_spend, starts_on, ends_on, outlet_ids, mode, shared_code, status").eq("id", id).maybeSingle()
    : { data: null };
  const c = data as (Coupon & { brand_id: string }) | null;
  const todayIso = new Date().toISOString().slice(0, 10);
  const live = !!c && c.mode === "shared" && c.status === "on" && c.ends_on >= todayIso;
  if (!c || !live) {
    return (
      <main className="wp-page">
        <div className="wp-card wp-center">
          <h1>This offer has ended</h1>
          <p>Ask the staff about today&apos;s offers.</p>
        </div>
        <footer className="wp-foot">Powered by BrandGills</footer>
      </main>
    );
  }
  const [{ data: brand }, { data: bp }, { data: stores }] = await Promise.all([
    admin.from("profiles").select("business_name, full_name").eq("id", c.brand_id).maybeSingle(),
    admin.from("brand_profiles").select("logo_url").eq("profile_id", c.brand_id).maybeSingle(),
    admin.from("wifi_outlets").select("id, name").eq("brand_id", c.brand_id),
  ]);
  const name = brand?.business_name || brand?.full_name || "Offer";
  const where = c.outlet_ids?.length ? (stores ?? []).filter((s) => c.outlet_ids.includes(s.id)).map((s) => s.name).join(", ") : `All ${name} stores`;
  const [v, s] = couponValue({ ...c, value: Number(c.value) });
  return (
    <main className="wp-page">
      <div className="wp-card wp-center">
        <div className="wp-brand">
          {bp?.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={bp.logo_url} alt="" />
          ) : (
            <span className="wp-mono">{name.slice(0, 2).toUpperCase()}</span>
          )}
          <div>
            <b>{name}</b>
            <small>{c.name}</small>
          </div>
        </div>
        <div style={{ fontSize: 56, fontWeight: 800, lineHeight: 1, color: "#8f6a1a" }}>{v}</div>
        <div style={{ fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase" }}>{s}</div>
        <p>
          {couponDesc({ ...c, value: Number(c.value) })}
          {Number(c.min_spend) ? ` on bills over AED ${Number(c.min_spend)}` : ""}.
        </p>
        <div style={{ padding: "12px 22px", border: "2px dashed #c9a24b", borderRadius: 12, fontFamily: "ui-monospace, Menlo, Consolas, monospace", fontSize: 26, fontWeight: 700, letterSpacing: ".1em" }}>{c.shared_code}</div>
        <p>Show this code at the counter.</p>
        <p style={{ fontSize: 12.5 }}>
          Valid {c.starts_on > todayIso ? `from ${day(c.starts_on)} ` : ""}until {day(c.ends_on)} · {where}
        </p>
      </div>
      <footer className="wp-foot">Powered by BrandGills</footer>
    </main>
  );
}
