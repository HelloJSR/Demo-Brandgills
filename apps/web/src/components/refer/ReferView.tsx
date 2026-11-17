"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Icon } from "@/components/icons/Icon";
import type { PlatformSettings } from "@brandgills/shared";

type Refer = PlatformSettings["creator_refer"];

export function rewardLabel(type: Refer["reward_type"], value: number): string {
  if (type === "cash") return `AED ${value}`;
  if (type === "days") return `${value} free membership day${value === 1 ? "" : "s"}`;
  return `${value} credits`;
}
export function fillMessage(t: string, name: string, link: string, r: Pick<Refer, "friend_value" | "reward_type">) {
  return t
    .replace(/\{name\}/g, name)
    .replace(/\{link\}/g, link)
    .replace(/\{reward\}/g, r.friend_value > 0 ? rewardLabel(r.reward_type, r.friend_value) : "a head start");
}
const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** The creator's Refer & Earn page. Also used as the live preview on the admin settings page. */
export function ReferView({ r, name, link, stats, preview = false }: { r: Refer; name: string; link: string; stats: { clicks: number; joined: number; rewarded: number }; preview?: boolean }) {
  const [qr, setQr] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    if (!showQr || !link) return;
    QRCode.toDataURL(link, { width: 340, margin: 1 }).then(setQr, () => setQr(null));
  }, [showQr, link]);
  const copy = async (what: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      /* clipboard blocked */
    }
  };
  const story = async () => {
    const W = 1080, H = 1920, c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const x = c.getContext("2d");
    if (!x) return;
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#2a2418");
    g.addColorStop(1, "#0d0d0f");
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    if (r.banner_url) {
      await new Promise<void>((done) => {
        const im = new Image();
        im.crossOrigin = "anonymous";
        im.onload = () => {
          const k = Math.max(W / im.width, H / im.height);
          x.globalAlpha = 0.45;
          x.drawImage(im, (W - im.width * k) / 2, (H - im.height * k) / 2, im.width * k, im.height * k);
          x.globalAlpha = 1;
          const s = x.createLinearGradient(0, 0, 0, H);
          s.addColorStop(0, "rgba(0,0,0,.2)");
          s.addColorStop(1, "rgba(0,0,0,.85)");
          x.fillStyle = s;
          x.fillRect(0, 0, W, H);
          done();
        };
        im.onerror = () => done();
        im.src = r.banner_url;
      });
    }
    x.strokeStyle = "rgba(217,168,86,.55)";
    x.lineWidth = 4;
    x.strokeRect(40, 40, W - 80, H - 80);
    x.textAlign = "center";
    x.textBaseline = "middle";
    const family = getComputedStyle(document.body).fontFamily || "Arial, sans-serif";
    const F = (w: number, s: number) => `${w} ${s}px ${family}`;
    x.fillStyle = "#d9a856";
    x.font = F(700, 40);
    x.fillText("BRANDGILLS", W / 2, 200);
    x.fillStyle = "#fff";
    x.font = F(700, 84);
    const lines: string[] = [];
    let line = "";
    for (const w of (r.title || "Refer & Earn").split(" ")) {
      if (x.measureText(`${line}${w}`).width > 860 && line) {
        lines.push(line.trim());
        line = "";
      }
      line += `${w} `;
    }
    lines.push(line.trim());
    lines.slice(0, 3).forEach((l, i) => x.fillText(l, W / 2, 420 + i * 100));
    let y = 420 + Math.min(3, lines.length) * 100 + 60;
    x.fillStyle = "#efcd8c";
    x.font = F(700, 60);
    x.fillText(r.friend_value > 0 ? `Join & get ${rewardLabel(r.reward_type, r.friend_value)}` : "Join BrandGills", W / 2, y);
    const q = document.createElement("canvas");
    await QRCode.toCanvas(q, link, { width: 520, margin: 0 });
    y += 120;
    x.fillStyle = "#fff";
    x.fillRect(W / 2 - 300, y, 600, 600);
    x.drawImage(q, W / 2 - 260, y + 40, 520, 520);
    x.fillStyle = "#c9c9cf";
    x.font = F(500, 40);
    x.fillText("Scan to join with my link", W / 2, y + 680);
    x.fillStyle = "#fff";
    x.font = F(700, 46);
    x.fillText(`Invited by ${name}`, W / 2, H - 200);
    try {
      const a = document.createElement("a");
      a.href = c.toDataURL("image/png");
      a.download = "brandgills-refer-story.png";
      a.click();
    } catch {
      /* a banner from another site can block the download */
    }
  };

  const max = Math.max(1, r.max_referrals);
  const pct = Math.min(100, (stats.rewarded / max) * 100);
  const earned = stats.rewarded * r.reward_value;
  const wa = `https://wa.me/?text=${encodeURIComponent(fillMessage(r.msg_whatsapp, name, link, r))}`;
  const mail = `mailto:?subject=${encodeURIComponent(fillMessage(r.msg_email_subject, name, link, r))}&body=${encodeURIComponent(fillMessage(r.msg_whatsapp, name, link, r))}`;

  return (
    <div className="re-page">
      <div className="re-hero">
        {r.banner_url && <div className="bn" style={{ backgroundImage: `url(${r.banner_url})` }} />}
        <span className="re-kick">
          <Icon name="users" size={11} /> Refer &amp; Earn
        </span>
        <h2>{r.title || "Refer & Earn"}</h2>
        {r.text && <p>{r.text}</p>}
        <div className="re-reward">
          <div>
            <small>You get</small>
            <b>{rewardLabel(r.reward_type, r.reward_value)}</b>
          </div>
          <div>
            <small>Your friend gets</small>
            <b>{r.friend_value > 0 ? rewardLabel(r.reward_type, r.friend_value) : "—"}</b>
          </div>
        </div>
        {r.ends_on && <div className="re-until">Offer ends {fmtDay(r.ends_on)}</div>}
      </div>

      <div className="re-card">
        <h4>How it works</h4>
        <div className="re-steps">
          <div className="re-step">
            <span className="no">1</span>
            <div>
              <b>Share your link</b>
              <small>On WhatsApp, Instagram or by e-mail.</small>
            </div>
          </div>
          <div className="re-step">
            <span className="no">2</span>
            <div>
              <b>{r.reward_when === "paid" ? "Your friend joins and takes a paid plan" : "Your friend joins BrandGills as a creator"}</b>
              <small>Using your link, so we know it was you.</small>
            </div>
          </div>
          <div className="re-step">
            <span className="no">3</span>
            <div>
              <b>You earn {rewardLabel(r.reward_type, r.reward_value)}</b>
              <small>For each friend, up to {max} friends.</small>
            </div>
          </div>
        </div>
      </div>

      <div className="re-card">
        <h4>Your link</h4>
        <div className="re-link">
          <code>{link}</code>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => copy("link", link)}>
            <Icon name={copied === "link" ? "check" : "copy"} size={13} /> {copied === "link" ? "Copied" : "Copy"}
          </button>
        </div>
        <div className="re-shares">
          <a className="btn btn-secondary btn-sm" href={preview ? undefined : wa} target="_blank" rel="noopener noreferrer">
            <Icon name="send" size={13} /> WhatsApp
          </a>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void story()}>
            <Icon name="image" size={13} /> Story image
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy("ig", fillMessage(r.msg_instagram, name, link, r))}>
            <Icon name={copied === "ig" ? "check" : "copy"} size={13} /> {copied === "ig" ? "Caption copied" : "Instagram caption"}
          </button>
          <a className="btn btn-secondary btn-sm" href={preview ? undefined : mail}>
            <Icon name="mail" size={13} /> E-mail
          </a>
          {r.show_qr && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowQr((v) => !v)}>
              <Icon name="qr" size={13} /> {showQr ? "Hide QR code" : "QR code"}
            </button>
          )}
        </div>
        {showQr && qr && (
          <div className="re-qr">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="QR code of your link" />
            <small>Scan to join with {name}&apos;s link</small>
          </div>
        )}
      </div>

      <div className="re-card">
        <h4>Your progress</h4>
        <div className="re-prog">
          <div>
            <b>{stats.clicks}</b>
            <small>Link opened</small>
          </div>
          <div>
            <b>{stats.joined}</b>
            <small>Friends joined</small>
          </div>
          <div>
            <b>{r.reward_type === "cash" ? `AED ${earned}` : r.reward_type === "days" ? `${earned} days` : earned}</b>
            <small>Earned</small>
          </div>
        </div>
        <div className="re-bar">
          <i style={{ width: `${pct}%` }} />
        </div>
        <div className="re-barlbl">
          <span>
            {stats.rewarded} of {max} rewards
          </span>
          <span>{Math.max(0, max - stats.rewarded)} left</span>
        </div>
      </div>
    </div>
  );
}
