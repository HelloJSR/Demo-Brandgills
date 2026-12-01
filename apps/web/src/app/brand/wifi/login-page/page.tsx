import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { createClient } from "@/lib/supabase/server";
import { DIAL_CODES } from "@/lib/currency";
import { PageHeader } from "@/components/ui/PageHeader";
import { WifiLoginBuilder } from "@/components/wifi/WifiLoginBuilder";
import { getWifiOutlets, getWifiSettings } from "@/lib/wifi/data";

// WiFi Marketing → WiFi login page: what the form asks and what happens after connecting.
export default async function WifiLoginPageSettings() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const [settings, outlets, role, { data: bp }] = await Promise.all([
    getWifiSettings(profile.id),
    getWifiOutlets(profile.id),
    currentWorkspaceRole(),
    supabase.from("brand_profiles").select("*").eq("profile_id", profile.id).maybeSingle(),
  ]);
  const links = (bp?.social_links ?? {}) as Record<string, string>;
  const firstActive = outlets.find((o) => o.active);
  return (
    <div>
      <PageHeader title="WiFi login page" sub="Choose what guests fill in before they get online. The same page is used at every store." />
      <WifiLoginBuilder
        initial={settings}
        brandName={profile.business_name || profile.full_name || "Your brand"}
        logoUrl={(bp?.logo_url as string | null) ?? null}
        dial={DIAL_CODES[profile.country ?? ""] ?? ""}
        profileLinks={{ google_review: (bp?.google_review_url as string | null) ?? null, instagram: links.instagram ?? null, website: (bp?.website as string | null) ?? null }}
        testCode={firstActive?.code ?? null}
        testStore={firstActive?.name ?? null}
        canEdit={role !== "viewer"}
      />
    </div>
  );
}
