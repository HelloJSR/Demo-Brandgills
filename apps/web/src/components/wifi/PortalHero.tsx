// The top of the guest WiFi login page: a dark black-and-gold band with the
// brand's logo, store and WiFi name. Shared by the real page and its previews.

const I = {
  wifi: "M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01M1.5 9a15 15 0 0 1 21 0",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4",
  clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  gift: "M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z",
};
export function PIcon({ d, size = 16 }: { d: keyof typeof I | string; size?: number }) {
  return (
    <svg className="wp-ic" width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d={(I as Record<string, string>)[d] ?? d} />
    </svg>
  );
}

export function PortalHero({ brandName, logoUrl, storeName, ssid }: { brandName: string; logoUrl: string | null; storeName: string; ssid?: string | null }) {
  return (
    <div className="wp-hero">
      <span className="wp-hero-glow" aria-hidden />
      <span className="wp-hero-grid" aria-hidden />
      <div className="wp-hero-top">
        <span className="wp-pill">
          <span className="wp-live" aria-hidden />
          Free WiFi
        </span>
        {ssid && (
          <span className="wp-ssid">
            <PIcon d="wifi" size={13} />
            {ssid}
          </span>
        )}
      </div>
      <div className="wp-brandrow">
        <span className="wp-logo">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" />
          ) : (
            brandName.slice(0, 2).toUpperCase()
          )}
        </span>
        <div>
          <b>{brandName}</b>
          <small>{storeName}</small>
        </div>
      </div>
      <span className="wp-waves" aria-hidden>
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}

/** "Free · 2 hours · Secure": the three promises under the title. */
export function PortalPerks({ hours }: { hours: number }) {
  return (
    <div className="wp-perks">
      <span>
        <PIcon d="gift" size={13} /> Free
      </span>
      <span>
        <PIcon d="clock" size={13} /> {hours >= 24 ? "All day" : `${hours} hour${hours === 1 ? "" : "s"}`}
      </span>
      <span>
        <PIcon d="shield" size={13} /> Secure
      </span>
    </div>
  );
}

/** The phone's status bar (time, signal, WiFi, battery) for the iPhone-style previews. */
export function PhoneStatus() {
  return (
    <div className="wf-sbar" aria-hidden>
      <span>9:41</span>
      <span className="wf-sbar-r">
        <svg viewBox="0 0 18 12" width="17" height="11">
          <rect x="0" y="8" width="3" height="4" rx="1" />
          <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
          <rect x="10" y="3" width="3" height="9" rx="1" />
          <rect x="15" y="0" width="3" height="12" rx="1" />
        </svg>
        <svg viewBox="0 0 16 12" width="15" height="11">
          <path d="M8 11.5 5.6 9a3.4 3.4 0 0 1 4.8 0zM3.2 6.6a6.8 6.8 0 0 1 9.6 0l-1.4 1.4a4.8 4.8 0 0 0-6.8 0zM.8 4.2a10.2 10.2 0 0 1 14.4 0l-1.4 1.4a8.2 8.2 0 0 0-11.6 0z" />
        </svg>
        <span className="wf-batt">
          <i />
        </span>
      </span>
    </div>
  );
}
