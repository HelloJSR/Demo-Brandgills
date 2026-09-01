import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import type { IconName } from "@/components/icons/Icon";

export function ComingSoon({ title, icon, note }: { title: string; icon: IconName; note: string }) {
  return (
    <div>
      <PageHeader title={title} />
      <div className="card">
        <EmptyState icon={icon} title="Coming in a future update" desc={note} />
      </div>
    </div>
  );
}
