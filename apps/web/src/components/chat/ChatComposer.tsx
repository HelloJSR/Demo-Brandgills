"use client";

import { useActionState } from "react";
import { sendCollabMessage, type ActionState } from "@/lib/actions/collaboration";
import { Icon } from "@/components/icons/Icon";
import { ChatFileForm } from "./ChatFileForm";

export function ChatComposer({ collaborationId }: { collaborationId: string }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(sendCollabMessage, undefined);

  return (
    <div>
      {state?.error && <div className="auth-error">{state.error}</div>}
      <div className="chat-composer">
        <div className="chat-composer-icons">
          <ChatFileForm collaborationId={collaborationId} iconOnly />
        </div>
        <form action={formAction} style={{ display: "contents" }}>
          <input type="hidden" name="collaboration_id" value={collaborationId} />
          <input name="body" type="text" placeholder="Write a message…" required autoComplete="off" />
          <button className="btn btn-gold" type="submit" disabled={pending}>
            <Icon name="send" size={15} /> {pending ? "…" : "Send"}
          </button>
        </form>
      </div>
    </div>
  );
}
