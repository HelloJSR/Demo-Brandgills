import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import type { WaButton, WaHeaderType, WaMediaType, WaMessageStatus } from "@/lib/whatsapp/types";

const BUTTON_ICON: Record<WaButton["type"], IconName> = { url: "external", phone: "phone", quick_reply: "reply", copy_code: "copy" };

const STATUS_TEXT: Record<WaMessageStatus, string> = {
  queued: "Sending",
  sent: "Sent",
  delivered: "Delivered",
  read: "Read",
  failed: "Not sent",
  received: "",
};

const TOKEN = /(```[^`]+```|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|https?:\/\/[^\s<]+)/g;

/** WhatsApp's own formatting: *bold*, _italic_, ~strike~, ```mono``` and links. */
function rich(text: string, keyPrefix = "t"): ReactNode[] {
  return text.split(TOKEN).map((p, i) => {
    const key = `${keyPrefix}${i}`;
    if (p.length > 6 && p.startsWith("```") && p.endsWith("```")) return <code key={key}>{p.slice(3, -3)}</code>;
    if (p.length > 2 && p.startsWith("*") && p.endsWith("*")) return <b key={key}>{rich(p.slice(1, -1), key)}</b>;
    if (p.length > 2 && p.startsWith("_") && p.endsWith("_")) return <i key={key}>{rich(p.slice(1, -1), key)}</i>;
    if (p.length > 2 && p.startsWith("~") && p.endsWith("~")) return <s key={key}>{rich(p.slice(1, -1), key)}</s>;
    if (/^https?:\/\//.test(p))
      return (
        <a key={key} href={p} target="_blank" rel="noopener noreferrer">
          {p}
        </a>
      );
    return p;
  });
}

export function WaText({ text }: { text: string }) {
  return <>{rich(text)}</>;
}

/** Delivery ticks: one for sent, two for delivered, two blue for read. */
export function WaTicks({ status }: { status: WaMessageStatus }) {
  if (status === "received") return null;
  return (
    <em className={`wa-ticks st-${status}`} title={STATUS_TEXT[status]}>
      {status === "failed" ? (
        <Icon name="warning" size={11} />
      ) : status === "queued" ? (
        <Icon name="clock" size={11} />
      ) : (
        <>
          <Icon name="check" size={11} />
          {status !== "sent" && <Icon name="check" size={11} />}
        </>
      )}
    </em>
  );
}

function HeaderMedia({ type, src }: { type: WaHeaderType; src?: string | null }) {
  if (type === "image")
    return src ? (
      // eslint-disable-next-line @next/next/no-img-element -- a customer-facing preview of a file in our own bucket
      <img className="wa-bubble-media" src={src} alt="Header" />
    ) : (
      <span className="wa-bubble-media empty">
        <Icon name="image" size={22} /> Header image
      </span>
    );
  if (type === "video")
    return (
      <span className="wa-bubble-media empty">
        <Icon name="video" size={22} /> Video
      </span>
    );
  return (
    <span className="wa-bubble-doc">
      <Icon name="agreement" size={18} /> PDF
    </span>
  );
}

/** A photo, video, voice note or document inside a chat bubble. */
export function WaMedia({ type, src, fileName, onOpen }: { type: WaMediaType; src: string | null; fileName?: string | null; onOpen?: (src: string) => void }) {
  if (type === "image" || type === "sticker") {
    if (!src) return <span className="wa-bubble-media empty">{type === "sticker" ? "Sticker" : "Photo"}</span>;
    return (
      <button type="button" className="wa-bubble-media-btn" onClick={() => onOpen?.(src)} title="Click to enlarge">
        {/* eslint-disable-next-line @next/next/no-img-element -- chat attachment, loaded through our media route */}
        <img className={`wa-bubble-media${type === "sticker" ? " sticker" : ""}`} src={src} alt={type === "sticker" ? "Sticker" : "Photo"} loading="lazy" />
      </button>
    );
  }
  if (type === "video") return src ? <video className="wa-bubble-media" src={src} controls preload="metadata" /> : <span className="wa-bubble-media empty">Video</span>;
  if (type === "audio") return src ? <audio className="wa-bubble-audio" src={src} controls preload="none" /> : <span className="wa-bubble-doc">Voice message</span>;
  if (type === "document")
    return (
      <a className="wa-bubble-doc" href={src ?? undefined} target="_blank" rel="noopener noreferrer">
        <Icon name="agreement" size={18} />
        <span>{fileName || "Document"}</span>
        <Icon name="download" size={14} />
      </a>
    );
  return (
    <span className="wa-bubble-doc">
      <Icon name={type === "location" ? "globe" : "creators"} size={16} /> {type === "location" ? "Location" : "Contact"}
    </span>
  );
}

export function WaTemplateButtons({ buttons }: { buttons: WaButton[] }) {
  if (!buttons.length) return null;
  // WhatsApp shows up to 3 buttons under the bubble; more collapse into "See all options".
  const shown = buttons.length > 3 ? buttons.slice(0, 2) : buttons;
  return (
    <div className="wa-bubble-btns">
      {shown.map((b, i) => (
        <span key={i}>
          <Icon name={BUTTON_ICON[b.type]} size={12} /> {b.text || (b.type === "copy_code" ? "Copy offer code" : "Button")}
        </span>
      ))}
      {buttons.length > 3 && (
        <span>
          <Icon name="list" size={12} /> See all options
        </span>
      )}
    </div>
  );
}

/** A WhatsApp message as the customer sees it: header, body, footer, buttons. */
export function WaBubble({
  direction = "out",
  headerType = "none",
  header,
  headerMedia,
  body,
  footer,
  buttons = [],
  time,
  status,
  note,
  error,
  sender,
  media,
  quoted,
  starred,
  reactions,
  children,
}: {
  direction?: "in" | "out";
  headerType?: WaHeaderType;
  header?: string | null;
  headerMedia?: string | null;
  body: string;
  footer?: string | null;
  buttons?: WaButton[];
  time?: string;
  status?: WaMessageStatus;
  /** An internal team note (never sent). */
  note?: boolean;
  error?: string | null;
  sender?: string | null;
  media?: ReactNode;
  /** The message this one replies to. */
  quoted?: ReactNode;
  starred?: boolean;
  reactions?: ReactNode;
  /** Extra controls placed after the bubble (hover actions, retry). */
  children?: ReactNode;
}) {
  const showHeaderMedia = headerType === "image" || headerType === "video" || headerType === "document";
  return (
    <div className={`wa-msg ${note ? "note" : direction}${status === "failed" ? " failed" : ""}`}>
      <div className="wa-bubble">
        {note && (
          <span className="wa-note-tag">
            <Icon name="lock" size={10} /> Internal note{sender ? ` · ${sender}` : ""}
          </span>
        )}
        {quoted}
        {showHeaderMedia && <HeaderMedia type={headerType} src={headerMedia} />}
        {header && headerType !== "image" && headerType !== "video" && headerType !== "document" && <strong className="wa-bubble-head">{header}</strong>}
        {media}
        {body && (
          <p>
            <WaText text={body} />
          </p>
        )}
        {footer && <small className="wa-bubble-foot">{footer}</small>}
        {(time || status) && (
          <span className="wa-bubble-meta">
            {starred && <Icon name="star" size={10} />}
            {time}
            {status && direction === "out" && !note && <WaTicks status={status} />}
          </span>
        )}
        {reactions}
      </div>
      <WaTemplateButtons buttons={buttons} />
      {children}
      {status === "failed" && error && !children && <span className="wa-msg-err">{error}</span>}
    </div>
  );
}

/** The phone mock around a message preview, like WhatsApp's own template preview. */
export function WaPhone({ title, children, small }: { title?: string; children: ReactNode; small?: boolean }) {
  return (
    <div className={`wa-phone${small ? " small" : ""}`}>
      {title && (
        <div className="wa-phone-bar">
          <span className="wa-av sm">
            <Icon name="creators" size={14} />
          </span>
          <b>{title}</b>
        </div>
      )}
      <div className="wa-phone-screen">{children}</div>
    </div>
  );
}
