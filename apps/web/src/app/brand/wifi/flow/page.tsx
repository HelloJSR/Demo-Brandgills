import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { DIAL_CODES } from "@/lib/currency";
import { PageHeader } from "@/components/ui/PageHeader";
import { WifiFlow } from "@/components/wifi/WifiFlow";
import { getWifiOutlets, getWifiSettings } from "@/lib/wifi/data";
import { AFTER_CONNECT } from "@/lib/wifi/types";

// WiFi Marketing → Customer flow: the guest's journey, step by step, with the
// brand's own QR, login form and after-connect link.
export default async function WifiFlowPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const [settings, outlets, { data: bp }] = await Promise.all([
    getWifiSettings(profile.id),
    getWifiOutlets(profile.id),
    supabase.from("brand_profiles").select("logo_url").eq("profile_id", profile.id).maybeSingle(),
  ]);
  const h = settings.session_hours;
  return (
    <div>
      <PageHeader title="Customer flow" sub="What a guest sees at your store, from scanning the QR to being online." />
      <WifiFlow
        stores={outlets.filter((o) => o.active).map((o) => ({ code: o.code, name: o.name, ssid: o.ssid, wifi_password: o.wifi_password }))}
        brandName={profile.business_name || profile.full_name || "Your brand"}
        logoUrl={(bp?.logo_url as string | null) ?? null}
        dial={DIAL_CODES[profile.country ?? ""] ?? ""}
        settings={settings}
        afterLabel={settings.after_connect === "nothing" ? null : (AFTER_CONNECT.find((a) => a.value === settings.after_connect)?.label ?? null)}
        sessionLabel={h === 24 ? "a whole day" : `${h} hour${h === 1 ? "" : "s"}`}
      />
    </div>
  );
}
