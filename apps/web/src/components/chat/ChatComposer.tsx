"use client";

import { useState, useTransition } from "react";
import { sendCollabMessage } from "@/lib/actions/collaboration";
import { Icon } from "@/components/icons/Icon";
import { ChatFileForm } from "./ChatFileForm";
import { EmojiPickerButton } from "./EmojiPickerButton";
import { VoiceRecorderButton } from "./VoiceRecorderButton";
import { ChatAiButton } from "./ChatAiButton";
import { useAiTools } from "@/components/ai/useAiTools";
import type { ReplyTarget, OptimisticChatMessageRow } from "./ChatThreadView";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

export function ChatComposer({
  collaborationId,
  replyTarget,
  onClearReply,
  viewerId,
  addOptimisticMessage,
  partnerName,
  conversation,
}: {
  collaborationId: string;
  replyTarget: ReplyTarget | null;
  onClearReply: () => void;
  viewerId: string;
  addOptimisticMessage: (message: OptimisticChatMessageRow) => void;
  /** For the AI button: who the message goes to, and the recent messages as "Name: text" lines. */
  partnerName: string;
  conversation: string;
}) {
  const [message, setMessage] = useState("");
  const aiOn = useAiTools();
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function handleSubmit(formData: FormData) {
    const body = String(formData.get("body") ?? "").trim();
    if (!body) return;
    setError(null);
    setMessage("");
    onClearReply();

    startTransition(async () => {
      // Show the message immediately instead of waiting out the server
      // round trip — it renders with a "Sending…" footer and settles into
      // the real message once the action resolves and the page revalidates.
      addOptimisticMessage({
        id: `optimistic-${Date.now()}`,
        sender_id: viewerId,
        type: "text",
        body,
        offer: null,
        file: null,
        campaignSnapshot: null,
        agreementId: null,
        created_at: new Date().toISOString(),
        deletedAt: null,
        replyTo: replyTarget,
        pending: true,
      });
      const result = await sendCollabMessage(undefined, formData);
      if (result?.error) setError(result.error);
    });
  }

  return (
    <div>
      {error && <div className="auth-error">{error}</div>}
      {replyTarget && (
        <div className="chat-reply-bar">
          <Icon name="reply" size={13} />
          <div className="chat-reply-bar-text">
            <span className="chat-reply-bar-sender">Replying to {replyTarget.senderLabel}</span>
            <span className="chat-reply-bar-snippet">{replyTarget.snippet}</span>
          </div>
          <button type="button" className="chat-reply-bar-cancel" onClick={onClearReply} aria-label="Cancel reply">
            <Icon name="close" size={13} />
          </button>
        </div>
      )}
      <div className="chat-composer">
        <div className="chat-composer-icons">
          <ChatFileForm collaborationId={collaborationId} iconOnly />
          <EmojiPickerButton onPick={(emoji) => setMessage((m) => m + emoji)} />
          <VoiceRecorderButton collaborationId={collaborationId} />
          {aiOn && <ChatAiButton message={message} onUse={setMessage} partnerName={partnerName} conversation={conversation} />}
        </div>
        <form action={handleSubmit} style={{ display: "contents" }} onSubmit={() => setMessage("")}>
          <input type="hidden" name="collaboration_id" value={collaborationId} />
          <input type="hidden" name="reply_to_id" value={replyTarget?.id ?? ""} />
          <input
            name="body"
            type="text"
            placeholder="Write a message…"
            required
            autoComplete="off"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <FieldSuggest kind="chat" starters />
          <button className="btn btn-gold" type="submit">
            <Icon name="send" size={15} /> Send
          </button>
        </form>
      </div>
    </div>
  );
}
