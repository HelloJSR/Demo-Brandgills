"use client";

import { useActionState, useRef } from "react";
import { sendChatFile, type ActionState } from "@/lib/actions/collaboration";
import { Icon } from "@/components/icons/Icon";

export function ChatFileForm({ collaborationId, iconOnly }: { collaborationId: string; iconOnly?: boolean }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(sendChatFile, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form action={formAction} ref={formRef} className="chat-file-form">
      <input type="hidden" name="collaboration_id" value={collaborationId} />
      {state?.error && <div className="auth-error">{state.error}</div>}
      <label
        className={iconOnly ? "icon-btn chat-quick-action" : "btn btn-secondary btn-sm chat-quick-action"}
        style={iconOnly ? { width: 32, height: 32 } : undefined}
        title="Share an image or PDF"
      >
        <Icon name="paperclip" size={iconOnly ? 14 : 13} />
        {!iconOnly && (pending ? "Sharing…" : "Share File")}
        <input
          type="file"
          name="file"
          accept="image/*,application/pdf"
          hidden
          disabled={pending}
          onChange={() => formRef.current?.requestSubmit()}
        />
      </label>
    </form>
  );
}
