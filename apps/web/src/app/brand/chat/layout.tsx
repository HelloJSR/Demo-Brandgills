import { getCurrentProfile } from "@/lib/auth/require-role";
import { getChatConversations } from "@/lib/chat-data";
import { ChatFocusBar } from "@/components/chat/ChatFocusBar";
import { ChatSidebar } from "@/components/chat/ChatSidebar";

export default async function BrandChatLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();
  const { conversations, stats } = await getChatConversations(profile.id, "brand");

  return (
    <div className="chat-focus-page">
      <ChatFocusBar portal="brand" title="Chat & Negotiation" sub="Campaign conversations, organized by collaboration." />
      <div className="chat-shell">
        <ChatSidebar conversations={conversations} stats={stats} basePath="/brand/chat" />
        <div className="chat-main">{children}</div>
      </div>
    </div>
  );
}
