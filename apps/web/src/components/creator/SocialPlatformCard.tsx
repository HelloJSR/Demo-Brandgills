import type { ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";
import { platformIconSrc } from "@/components/creator/PlatformBadge";
import { fmtDate, fmtNumber } from "@/lib/format";

export const SOCIAL_PLATFORMS = ["Instagram", "Facebook", "YouTube", "TikTok", "LinkedIn", "X", "Pinterest", "Snapchat", "Website"] as const;
export const AUTO_SYNCED_PLATFORMS = new Set<string>(["YouTube", "Instagram", "Facebook"]);

/** Platforms with a working verified connect. Add TikTok / X here once their developer apps are approved. */
export const LIVE_PLATFORMS: readonly string[] = ["Instagram", "Facebook", "YouTube", "Snapchat"];

/** How a platform gets connected — shown on cards that aren't connected yet. */
const CONNECT_HINT: Record<string, string> = {
  Instagram: "Verified login",
  Facebook: "Verified login",
  YouTube: "Ownership check",
  Snapchat: "Verified login",
  TikTok: "Verified login",
  X: "Verified login",
};

export interface SocialAccountView {
  id: string;
  handle: string;
  followers: number;
  engagement: number;
  last_synced_at: string | null;
  ownership_verified: boolean;
}

/** The platform's real logo; falls back to a plain globe if there is none. */
function PlatformLogo({ platform }: { platform: string }) {
  const src = platformIconSrc(platform);
  return (
    <span className="social-logo">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" aria-hidden="true" width={44} height={44} />
      ) : (
        <Icon name="globe" size={26} />
      )}
    </span>
  );
}

/**
 * One card per platform. Connected → full colour with live numbers; not
 * connected → the same card in greyscale with skeleton bars, so the whole set
 * of platforms is visible at a glance and every card has the same shape.
 */
export function SocialPlatformCard({
  platform,
  account,
  refreshAction,
  connectSlot,
  index = 0,
}: {
  platform: string;
  account?: SocialAccountView;
  /** Server action that re-pulls the numbers (auto-synced platforms only). */
  refreshAction?: (formData: FormData) => void | Promise<void>;
  /** The Connect / Update button (opens the connect popup). */
  connectSlot: ReactNode;
  index?: number;
}) {
  const connected = !!account;
  const autoSynced = AUTO_SYNCED_PLATFORMS.has(platform);
  const live = LIVE_PLATFORMS.includes(platform);

  return (
    <div className={`social-account-card social-platform-card ${connected ? "is-connected" : "is-empty"} ${live ? "is-live" : "is-soon"}`} style={{ animationDelay: `${index * 45}ms` }}>
      <div className="social-account-top">
        <PlatformLogo platform={platform} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="social-account-name">{platform}</div>
          {connected ? (
            <span className="social-status social-status-on">
              <span className="social-status-dot" /> Connected
            </span>
          ) : (
            <span className="social-status social-status-off">
              <span className="social-status-dot" /> Not connected
            </span>
          )}
          {connected ? <div className="social-account-handle">{account.handle}</div> : <div className="social-skel social-skel-handle" aria-hidden="true" />}
        </div>
      </div>

      <div className="social-account-tags">
        {connected ? (
          <>
            {autoSynced && <span className="badge badge-gold">Auto-synced</span>}
            {account.ownership_verified ? (
              <span className="idn-pill ok" title="Ownership verified — this channel is confirmed to be yours">
                <Icon name="shield" size={10} /> Verified owner
              </span>
            ) : (
              <span className="idn-pill" title="Self-reported — not verified by BrandGills">
                Self-reported
              </span>
            )}
          </>
        ) : (
          <span className="social-hint">{live ? (CONNECT_HINT[platform] ?? "Self-reported") : "Self-reported · live login soon"}</span>
        )}
      </div>

      <div className="social-account-stats">
        <div>
          {connected ? <div className="social-account-stat-value">{fmtNumber(account.followers)}</div> : <div className="social-skel social-skel-stat" aria-hidden="true" />}
          <div className="social-account-stat-label">Followers</div>
        </div>
        <div>
          {connected ? (
            <div className="social-account-stat-value">{account.engagement > 0 ? `${account.engagement}%` : "—"}</div>
          ) : (
            <div className="social-skel social-skel-stat" aria-hidden="true" />
          )}
          <div className="social-account-stat-label">Engagement</div>
        </div>
      </div>

      <div className="social-account-footer">
        <span className="social-account-synced">
          {connected ? (account.last_synced_at ? `Last synced ${fmtDate(account.last_synced_at)}` : "Not synced yet") : "Connect to show your reach"}
        </span>
        <div className="social-account-actions">
          {connected && autoSynced && refreshAction && (
            <form action={refreshAction}>
              <button type="submit" className="icon-btn" title="Sync now" style={{ width: 30, height: 30 }}>
                <Icon name="refresh" size={14} />
              </button>
            </form>
          )}
          {connectSlot}
        </div>
      </div>
    </div>
  );
}
