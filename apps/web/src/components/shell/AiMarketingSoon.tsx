import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";

// What users see from the AI Marketing menu item until it opens (lib/ai-marketing.ts).
export function AiMarketingSoon() {
  return (
    <div>
      <PageHeader title="AI Marketing" />
      <div className="card">
        <EmptyState icon="ai" title="Launching soon" desc="New AI marketing tools are on the way. We'll let you know as soon as they're ready." />
      </div>
    </div>
  );
}
