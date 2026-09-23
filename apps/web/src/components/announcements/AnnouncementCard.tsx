import Image from "next/image";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { ANNOUNCEMENT_TZ_LABEL, announcementDateChip, fmtAnnouncementWhen } from "@/lib/announcements";
import { ANNOUNCEMENT_KIND_META, type Announcement, type AnnouncementKind } from "@brandgills/shared";

export type AnnouncementCardData = Pick<
  Announcement,
  | "title"
  | "body"
  | "kind"
  | "image_url"
  | "cta_label"
  | "cta_url"
  | "schedule_mode"
  | "event_starts_at"
  | "event_ends_at"
  | "venue_name"
  | "venue_address"
  | "venue_map_url"
  | "location_mode"
  | "online_url"
  | "online_code"
>;

const KIND_ICON: Record<AnnouncementKind, IconName> = {
  announcement: "marketing",
  event: "calendar",
  promotion: "star",
  feature: "rocket",
  maintenance: "warning",
};

// Presentational only (no hooks) so it renders the same in the admin list,
// the admin form's live preview and the portal banner.
export function AnnouncementCard({
  a,
  topRight,
  footer,
  compact,
}: {
  a: AnnouncementCardData;
  /** Badges / dismiss button in the header row. */
  topRight?: ReactNode;
  /** Admin actions under the card. */
  footer?: ReactNode;
  /** Portal banner mode: smaller image, clamped text. */
  compact?: boolean;
}) {
  const when = fmtAnnouncementWhen(a);
  const chip = announcementDateChip(a);
  const hasVenue = a.location_mode === "venue" && !!(a.venue_name || a.venue_address);
  const isOnline = a.location_mode === "online" && !!a.online_url;

  return (
    <article className={`ann-card kind-${a.kind}${a.image_url ? " has-image" : ""}${compact ? " compact" : ""}`}>
      {a.image_url && (
        <div className="ann-card-media">
          <Image src={a.image_url} alt="" fill sizes={compact ? "220px" : "(max-width: 900px) 100vw, 420px"} style={{ objectFit: "cover" }} />
        </div>
      )}
      <div className="ann-card-body">
        <div className="ann-card-top">
          <span className="ann-kind-chip">
            <Icon name={KIND_ICON[a.kind] ?? "marketing"} size={12} />
            {ANNOUNCEMENT_KIND_META[a.kind]?.label ?? a.kind}
          </span>
          {topRight && <div className="ann-card-top-right">{topRight}</div>}
        </div>

        <div className="ann-card-main">
          {chip && (
            <div className="ann-date-chip" aria-hidden="true">
              <b>{chip.day}</b>
              <span>{chip.month}</span>
            </div>
          )}
          <div className="ann-card-text">
            <h4 className="ann-card-title">{a.title || "Announcement title"}</h4>
            {a.body && <p className="ann-card-desc">{a.body}</p>}
          </div>
        </div>

        {(when || hasVenue || isOnline) && (
          <div className="ann-card-meta">
            {when && (
              <span className="ann-meta-item" title={ANNOUNCEMENT_TZ_LABEL}>
                <Icon name="clock" size={13} />
                {when}
              </span>
            )}
            {hasVenue && (
              <span className="ann-meta-item">
                <Icon name="building" size={13} />
                <span>
                  {a.venue_name && <b>{a.venue_name}</b>}
                  {a.venue_name && a.venue_address ? ", " : ""}
                  {a.venue_address}
                </span>
                {a.venue_map_url && (
                  <a className="link" href={a.venue_map_url} target="_blank" rel="noreferrer">
                    Map
                  </a>
                )}
              </span>
            )}
            {isOnline && (
              <span className="ann-meta-item">
                <Icon name="video" size={13} />
                <span>Online</span>
                <a className="link" href={a.online_url!} target="_blank" rel="noreferrer">
                  Join link
                </a>
                {a.online_code && (
                  <span className="ann-online-code" title="Meeting code / passcode">
                    Code: <b>{a.online_code}</b>
                  </span>
                )}
              </span>
            )}
          </div>
        )}

        {a.cta_label && a.cta_url && (
          <div>
            <a className="btn btn-gold btn-sm" href={a.cta_url} target="_blank" rel="noreferrer">
              {a.cta_label} <Icon name="arrowRight" size={13} />
            </a>
          </div>
        )}

        {footer && <div className="ann-card-footer">{footer}</div>}
      </div>
    </article>
  );
}
