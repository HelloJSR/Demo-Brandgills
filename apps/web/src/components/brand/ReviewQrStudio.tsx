"use client";

import { useActionState, useEffect, useState } from "react";
import QRCode from "qrcode";
import { Icon } from "@/components/icons/Icon";
import { saveReviewLink, type ReviewLinkState } from "@/lib/actions/google-business";
import { reviewUrlFrom } from "@/lib/review-link";

const THEMES = [
  { key: "gold", label: "Gold", dark: "#1a1206", bg: "#f3a33a" },
  { key: "dark", label: "Charcoal", dark: "#141519", bg: "#ffffff" },
  { key: "blue", label: "Google blue", dark: "#1a4fb5", bg: "#ffffff" },
] as const;

/** Google review link + QR poster: paste a Place ID or review link, get a QR to download or print. */
export function ReviewQrStudio({ brandName, logoUrl, initialPlace, initialHeadline }: { brandName: string; logoUrl: string | null; initialPlace: string; initialHeadline: string }) {
  const [state, action, pending] = useActionState<ReviewLinkState, FormData>(saveReviewLink, undefined);
  const [place, setPlace] = useState(initialPlace);
  const [headline, setHeadline] = useState(initialHeadline || "Loved your visit? Leave us a review!");
  const [theme, setTheme] = useState<(typeof THEMES)[number]["key"]>("gold");
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const url = reviewUrlFrom(place);
  const t = THEMES.find((x) => x.key === theme)!;

  useEffect(() => {
    let alive = true;
    if (!url) {
      queueMicrotask(() => alive && setQr(null));
      return;
    }
    QRCode.toDataURL(url, { width: 640, margin: 1, errorCorrectionLevel: "M", color: { dark: t.dark, light: "#ffffff" } })
      .then((d) => alive && setQr(d))
      .catch(() => alive && setQr(null));
    return () => {
      alive = false;
    };
  }, [url, t.dark]);

  const slug = brandName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "brand";
  const downloadPng = () => {
    if (!qr) return;
    const a = document.createElement("a");
    a.href = qr;
    a.download = `${slug}-google-review-qr.png`;
    a.click();
  };
  const downloadSvg = async () => {
    if (!url) return;
    const svg = await QRCode.toString(url, { type: "svg", margin: 1, color: { dark: t.dark, light: "#ffffff" } });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    a.download = `${slug}-google-review-qr.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const copy = async () => {
    if (!url) return;
    await navigator.clipboard.writeText(url).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="rq">
      <form action={action} className="card rq-form">
        <div className="card-header">
          <h3>
            <Icon name="link" size={15} /> Your review link
          </h3>
        </div>
        {state?.error && <div className="auth-error mb-8">{state.error}</div>}
        {state?.success && <div className="dl-success">{state.success}</div>}
        <div className="field">
          <label htmlFor="place">Google Place ID or review link</label>
          <input id="place" name="place" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="ChIJN1t_tDeuEmsRUsoyG83frY4  or  https://g.page/r/…/review" />
          <small className="text-muted">
            Find your Place ID with Google&apos;s{" "}
            <a href="https://developers.google.com/maps/documentation/places/web-service/place-id" target="_blank" rel="noreferrer noopener">
              Place ID finder
            </a>
            , or copy the &ldquo;Ask for reviews&rdquo; link from your Google Business Profile.
          </small>
          {place.trim() && !url && <small className="rq-bad">That doesn&apos;t look like a Place ID or a Google link.</small>}
        </div>
        <div className="field">
          <label htmlFor="headline">Poster headline</label>
          <input id="headline" name="headline" value={headline} maxLength={80} onChange={(e) => setHeadline(e.target.value)} />
        </div>
        <div className="field">
          <label>Poster colour</label>
          <div className="rq-themes">
            {THEMES.map((x) => (
              <button type="button" key={x.key} className={theme === x.key ? "active" : ""} onClick={() => setTheme(x.key)}>
                <i style={{ background: x.bg, borderColor: x.dark }} /> {x.label}
              </button>
            ))}
          </div>
        </div>
        <div className="rq-actions">
          <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={copy} disabled={!url}>
            <Icon name={copied ? "checkCircle" : "link"} size={13} /> {copied ? "Copied" : "Copy link"}
          </button>
          {url && (
            <>
              <a className="btn btn-secondary btn-sm" href={url} target="_blank" rel="noreferrer noopener">
                Test link
              </a>
              <a className="btn btn-secondary btn-sm" href={`https://wa.me/?text=${encodeURIComponent(`${headline} ${url}`)}`} target="_blank" rel="noreferrer noopener">
                Share on WhatsApp
              </a>
            </>
          )}
        </div>
      </form>

      <div className="rq-preview">
        <div className={`rq-poster ${theme}`} id="rq-poster">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="rq-logo" src={logoUrl} alt="" />
          ) : (
            <span className="rq-logo rq-initial">{brandName.slice(0, 1).toUpperCase()}</span>
          )}
          <b className="rq-name">{brandName}</b>
          <p className="rq-head">{headline}</p>
          <div className="rq-stars" aria-hidden>
            {Array.from({ length: 5 }, (_, i) => (
              <Icon key={i} name="star" size={18} />
            ))}
          </div>
          <div className="rq-code">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="Google review QR code" />
            ) : (
              <span>Add your Place ID to generate the QR</span>
            )}
          </div>
          <small className="rq-foot">Scan with your phone camera · Review us on Google</small>
        </div>
        <div className="rq-actions center">
          <button type="button" className="btn btn-secondary btn-sm" onClick={downloadPng} disabled={!qr}>
            <Icon name="download" size={13} /> PNG
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={downloadSvg} disabled={!url}>
            <Icon name="download" size={13} /> SVG
          </button>
          <button type="button" className="btn btn-gold btn-sm" onClick={() => window.print()} disabled={!qr}>
            Print poster
          </button>
        </div>
      </div>
    </div>
  );
}
