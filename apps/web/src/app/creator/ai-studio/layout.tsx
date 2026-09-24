import type { ReactNode } from "react";
import { FeatureGate } from "@/components/access/FeatureGate";
import { ChatFocusBar } from "@/components/chat/ChatFocusBar";

// Full-screen studio (like Chat). Admin → Access Control decides whether it's
// free, needs a one-time credit unlock, or is turned off.
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="chat-focus-page gx-page">
      <ChatFocusBar portal="creator" icon="ai" className="gx-bar" title="AI Content Studio" sub="Write, design and create videos with AI — everything you make is saved to your Library." />
      <div className="gx-page-body">
        <FeatureGate featureKey="creator.ai_studio">{children}</FeatureGate>
      </div>
    </div>
  );
}
