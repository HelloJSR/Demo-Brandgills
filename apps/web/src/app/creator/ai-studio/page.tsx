import { ComingSoon } from "@/components/ui/ComingSoon";

// The old studio code was removed on 30 Nov 2026 (copy in ai-studio-backup-2026-11-30,
// next to the repo) — this page just shows "Coming Soon" until a new studio is built.
export default function AiStudioPage() {
  return (
    <ComingSoon
      title="AI Content Studio"
      icon="ai"
      note="Captions, hashtags, scripts, images and short videos — written and created with AI, all saved to your library. We're polishing it and it will be available soon."
    />
  );
}
