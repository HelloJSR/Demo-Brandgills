"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Icon } from "@/components/icons/Icon";

/** Referral code + link with copy, share and a downloadable QR (§4.22 "unique referral code and link"). */
export function ReferralLinkCard({ code, link, compact = false }: { code: string | null; link: string | null; compact?: boolean }) {
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState<"code" | "link" | null>(null);

  useEffect(() => {
    let alive = true;
    if (!link || compact) return;
    QRCode.toDataURL(link, { width: 560, margin: 1, errorCorrectionLevel: "M" })
      .then((d) => alive && setQr(d))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [link, compact]);

  const copy = async (what: "code" | "link") => {
    const text = what === "code" ? code : link;
    if (!text) return;
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopied(what);
    setTimeout(() => setCopied(null), 1500);
  };

  if (!code || !link) {
    return (
      <div className="sp-ref sp-ref-empty">
        <Icon name="qr" size={18} />
        <span>Your referral code is being set up by BrandGills — it&apos;ll appear here.</span>
      </div>
    );
  }

  const shareText = `Join BrandGills with my referral link: ${link}`;
  return (
    <div className={`sp-ref${compact ? " compact" : ""}`}>
      <div className="sp-ref-main">
        <span className="sp-ref-label">Your referral code</span>
        <div className="sp-ref-code">
          <b>{code}</b>
          <button type="button" onClick={() => copy("code")} aria-label="Copy code">
            <Icon name={copied === "code" ? "check" : "copy"} size={13} />
          </button>
        </div>
        <span className="sp-ref-label">Referral link</span>
        <div className="sp-ref-link">
          <span>{link}</span>
          <button type="button" className="btn btn-gold btn-sm" onClick={() => copy("link")}>
            <Icon name={copied === "link" ? "check" : "link"} size={13} /> {copied === "link" ? "Copied" : "Copy link"}
          </button>
        </div>
        <div className="sp-ref-share">
          <a className="btn btn-secondary btn-sm" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer noopener">
            WhatsApp
          </a>
          <a className="btn btn-secondary btn-sm" href={`mailto:?subject=${encodeURIComponent("Join BrandGills")}&body=${encodeURIComponent(shareText)}`}>
            <Icon name="mail" size={13} /> E-mail
          </a>
          <a className="btn btn-secondary btn-sm" href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(link)}`} target="_blank" rel="noreferrer noopener">
            LinkedIn
          </a>
        </div>
      </div>
      {!compact && (
        <div className="sp-ref-qr">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt="Referral QR code" />
          ) : (
            <span className="sp-ref-qr-ph" />
          )}
          <a className={`btn btn-secondary btn-sm${qr ? "" : " disabled"}`} href={qr ?? undefined} download={`brandgills-referral-${code}.png`}>
            <Icon name="download" size={13} /> Download QR
          </a>
        </div>
      )}
    </div>
  );
}
