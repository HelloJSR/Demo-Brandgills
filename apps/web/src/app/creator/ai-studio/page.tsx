import { ComingSoon } from "@/components/ui/ComingSoon";

// The studio itself (components/ai/AiStudio.tsx, lib/actions/ai.ts) is kept
// as is — this page just shows "Coming Soon" until it is switched back on.
export default function AiStudioPage() {
  return (
    <ComingSoon
      title="AI Content Studio"
      icon="ai"
      note="Captions, hashtags, scripts, images and short videos — written and created with AI, all saved to your library. We're polishing it and it will be available soon."
    />
  );
}
