import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { getChatThreadDetail } from "@/lib/chat-data";
import { ChatThreadView } from "@/components/chat/ChatThreadView";
import { currencyForCountry } from "@/lib/currency";
import { getChatContactState } from "@/lib/access";

export default async function BrandChatThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const thread = await getChatThreadDetail(id, profile.id);
  if (!thread) notFound();
  const currency = currencyForCountry(profile.country);
  const contactLock = await getChatContactState(thread.collaborationId);

  return (
    <ChatThreadView
      thread={thread}
      viewerId={profile.id}
      viewerName={profile.business_name || profile.full_name || profile.username || "Me"}
      viewerRole="brand"
      country={profile.country}
      currencySymbol={currency.symbol}
      contactLock={contactLock}
    />
  );
}
