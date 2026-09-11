import { getCurrentProfile } from "@/lib/auth/require-role";
import { getCreatorChatConversations } from "@/lib/chat-data";
import { PageHeader } from "@/components/ui/PageHeader";
import { ChatSidebar } from "@/components/chat/ChatSidebar";

export default async function CreatorChatLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();
  const { conversations, stats } = await getCreatorChatConversations(profile.id);

  return (
    <div>
      <PageHeader title="Chat & Negotiation" sub="Campaign conversations, organized by collaboration." />
      <div className="chat-shell">
        <ChatSidebar conversations={conversations} stats={stats} />
        <div className="chat-main">{children}</div>
      </div>
    </div>
  );
}
