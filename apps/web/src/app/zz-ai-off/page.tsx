"use client";

import { AiTextarea } from "@/components/ai/AiTextarea";
import { RichTextEditor } from "@/components/ui/RichTextEditor";

// Local-only demo (never pushed): AI buttons must not show outside the admin panel.
export default function Page() {
  return (
    <div style={{ padding: 40, maxWidth: 640, display: "grid", gap: 20 }}>
      <AiTextarea name="a" placeholder="Plain textarea" rows={3} />
      <RichTextEditor name="b" />
    </div>
  );
}
