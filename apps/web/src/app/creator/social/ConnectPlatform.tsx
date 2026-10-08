"use client";

import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { SocialForm } from "./SocialForm";

// The button on a platform card plus the popup it opens. The popup holds the
// same verified-login / ownership-check / manual flows that used to sit under
// the platform dropdown, now scoped to the one platform the card is for.
export function ConnectPlatform({ platform, code, connected, verified = false }: { platform: string; code: string; connected?: boolean; verified?: boolean }) {
  const [open, setOpen] = useState(false);
  const reconnect = connected && (platform === "Instagram" || platform === "Facebook");

  return (
    <>
      {connected ? (
        <button type="button" className="icon-btn" title={reconnect ? `Reconnect ${platform}` : `Update ${platform}`} style={{ width: 30, height: 30 }} onClick={() => setOpen(true)}>
          <Icon name="edit" size={14} />
        </button>
      ) : (
        <button type="button" className="btn btn-gold btn-sm social-connect-btn" onClick={() => setOpen(true)}>
          <Icon name="plus" size={13} /> Connect
        </button>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={connected ? `${reconnect ? "Reconnect" : "Update"} ${platform}` : `Connect ${platform}`}>
        <SocialForm platform={platform} code={code} verified={verified} onDone={() => setOpen(false)} />
      </Modal>
    </>
  );
}
