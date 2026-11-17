import { requireRole } from "@/lib/auth/require-role";
import { getPlatformSettings } from "@/lib/platform-settings";
import { referResults } from "@/lib/creator-refer";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import { ReferEarnEditor } from "@/components/admin/ReferEarnEditor";
import "../../../refer-earn.css";

// Admin → Platform Settings → Refer & Earn: the landing page, reward, share
// kit and who sees the tab, with a live preview and the results.
export default async function ReferEarnSettingsPage() {
  await requireRole("admin");
  const [settings, results] = await Promise.all([getPlatformSettings(), referResults()]);
  return <ReferEarnEditor initial={settings.creator_refer} results={results} countries={COUNTRY_OPTIONS.map((c) => ({ value: c.code, label: c.label }))} />;
}
