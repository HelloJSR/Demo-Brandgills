import "../../niches-admin.css";
import { PageHeader } from "@/components/ui/PageHeader";
import { NichesManager } from "@/components/admin/NichesManager";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getNicheUsage } from "@/lib/niches";

// Admin → Niches: the list used in campaign forms, creator profiles and the niche filters.
export default async function AdminNichesPage() {
  const [{ niches }, usage] = await Promise.all([getPlatformSettings(), getNicheUsage()]);
  return (
    <div>
      <PageHeader title="Niches" sub="The list used in campaign forms, creator profiles and the niche filter. Add a niche here and it appears everywhere." />
      <NichesManager initialItems={niches.items} usage={Object.fromEntries(usage)} />
    </div>
  );
}
