"use client";

import { useActionState } from "react";
import { sendCollabMessage, type ActionState } from "@/lib/actions/collaboration";
import { fmtDate } from "@/lib/format";

interface Message {
  id: string;
  sender_id: string;
  body: string | null;
  created_at: string;
}

export function ChatBox({
  collaborationId,
  messages,
  viewerId,
  otherPartyName,
}: {
  collaborationId: string;
  messages: Message[];
  viewerId: string;
  otherPartyName: string;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(sendCollabMessage, undefined);

  return (
    <div className="card">
      <div className="card-header">
        <h3>Chat with {otherPartyName}</h3>
      </div>
      <div className="collab-chat-log">
        {messages.length === 0 ? (
          <div className="text-sm text-muted" style={{ padding: "12px 0" }}>
            No messages yet — say hello.
          </div>
        ) : (
          messages.map((m) => (
            <div className={`collab-msg${m.sender_id === viewerId ? " mine" : ""}`} key={m.id}>
              <div className="collab-msg-body">{m.body}</div>
              <div className="collab-msg-time">{fmtDate(m.created_at)}</div>
            </div>
          ))
        )}
      </div>
      <form action={formAction} className="collab-chat-form">
        <input type="hidden" name="collaboration_id" value={collaborationId} />
        {state?.error && <div className="auth-error mb-8">{state.error}</div>}
        <div className="flex gap-8">
          <input name="body" type="text" placeholder="Write a message…" required style={{ flex: 1 }} />
          <button className="btn btn-gold" type="submit" disabled={pending}>
            {pending ? "…" : "Send"}
          </button>
        </div>
      </form>
    </div>
  );
}
