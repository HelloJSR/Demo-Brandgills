"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";

// The message box while the agreement isn't signed by both sides: it looks
// like the real composer but nothing can be typed — clicking it (or any of
// its icons) opens a popup that says why and what to do next.

export function ChatLockedComposer({
  viewerRole,
  partnerName,
  status,
  agreementHref,
  onSendAgreement,
  sendLabel = "Send Agreement",
  waitingForPayment = false,
  payAction,
}: {
  /** Signed by both, but the brand hasn't secured the payment yet. */
  waitingForPayment?: boolean;
  /** Brand only: the pay button, shown in the popup too. */
  payAction?: ReactNode;
  viewerRole: "creator" | "brand";
  partnerName: string;
  /** Where things stand, e.g. "The brand hasn't sent the agreement yet." */
  status: ReactNode;
  /** The agreement page — shown when there's an agreement the viewer can open and sign. */
  agreementHref?: string | null;
  /** Brand only: opens the send-agreement form. */
  onSendAgreement?: () => void;
  sendLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const show = () => setOpen(true);

  return (
    <>
      <div className="chat-composer chat-composer-locked" role="button" tabIndex={0} aria-label={waitingForPayment ? "Chat is locked until the payment is secured" : "Chat is locked until the agreement is signed"} onClick={show} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), show())}>
        <div className="chat-composer-icons">
          <span className="icon-btn" style={{ width: 32, height: 32 }}>
            <Icon name="paperclip" size={15} />
          </span>
          <span className="icon-btn" style={{ width: 32, height: 32 }}>
            <Icon name="smile" size={15} />
          </span>
          <span className="icon-btn" style={{ width: 32, height: 32 }}>
            <Icon name="mic" size={15} />
          </span>
        </div>
        <span className="chat-locked-input">
          <Icon name="lock" size={13} /> {waitingForPayment ? "Messaging opens once the payment is secured" : "Messaging is locked until the agreement is signed"}
        </span>
        <span className="btn btn-gold chat-locked-send">
          <Icon name="send" size={15} /> Send
        </span>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Chat is locked">
        <div className="chat-locked-popup">
          <span className="chat-locked-ic">
            <Icon name="lock" size={22} />
          </span>
          <p className="chat-locked-lead">
            {waitingForPayment
              ? viewerRole === "brand"
                ? "The agreement is signed. Secure the payment to open the chat."
                : "The agreement is signed. The chat opens as soon as the brand secures the payment."
              : `You can't chat until the agreement is signed by both you and ${viewerRole === "brand" ? "the creator" : "the brand"}.`}
          </p>
          <p className="text-sm text-muted">{status}</p>
          <div className="chat-locked-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
              Got it
            </button>
            {viewerRole === "brand" && onSendAgreement && (
              <button
                type="button"
                className="btn btn-gold"
                onClick={() => {
                  setOpen(false);
                  onSendAgreement();
                }}
              >
                <Icon name="agreement" size={14} /> {sendLabel}
              </button>
            )}
            {payAction}
            {agreementHref && (
              <Link href={agreementHref} className={`btn ${viewerRole === "brand" && onSendAgreement ? "btn-secondary" : "btn-gold"}`}>
                <Icon name="agreement" size={14} /> Open agreement
              </Link>
            )}
          </div>
          <p className="chat-locked-note">With {partnerName}</p>
        </div>
      </Modal>
    </>
  );
}
