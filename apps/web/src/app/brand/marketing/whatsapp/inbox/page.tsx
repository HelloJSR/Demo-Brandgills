import { getCurrentProfile } from "@/lib/auth/require-role";
import { getActor } from "@/lib/workspace";
import { getWaAccount, getWaConversations, getWaLabels, getWaMessages, getWaQuickReplies, getWaTemplates } from "@/lib/whatsapp/data";
import { nowMs } from "@/lib/format";
import { WaInbox } from "@/components/whatsapp/WaInbox";

export default async function WhatsAppInboxPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const [profile, params, actor] = await Promise.all([getCurrentProfile(), searchParams, getActor()]);
  const [account, conversations, templates, labels, quickReplies] = await Promise.all([
    getWaAccount(profile.id),
    getWaConversations(profile.id),
    getWaTemplates(profile.id),
    getWaLabels(profile.id),
    getWaQuickReplies(profile.id),
  ]);
  // The layout shows the activation screen instead when there is no account yet.
  if (!account) return null;
  const activeId = params.c && conversations.some((c) => c.id === params.c) ? params.c : null;
  const messages = activeId ? await getWaMessages(profile.id, activeId) : [];
  return (
    <WaInbox
      conversations={conversations}
      activeId={activeId}
      messages={messages}
      templates={templates.filter((t) => t.status === "approved")}
      labels={labels}
      quickReplies={quickReplies}
      account={account}
      meId={actor?.id ?? profile.id}
      now={nowMs()}
    />
  );
}
