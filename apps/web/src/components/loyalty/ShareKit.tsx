"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { couponValue, type Coupon } from "@/lib/loyalty/types";

// Ready-to-post images for a shared coupon code: Instagram story, WhatsApp / post
// and a counter stand to print. Drawn on a canvas so the download is exactly the preview.

const FORMATS = {
  story: { label: "Instagram story", size: "1080 × 1920", w: 1080, h: 1920, icon: [9, 16] },
  square: { label: "WhatsApp / post", size: "1080 × 1080", w: 1080, h: 1080, icon: [12, 12] },
  stand: { label: "Counter stand", size: "A6 card to print", w: 1240, h: 1748, icon: [10, 14] },
} as const;
type Fmt = keyof typeof FORMATS;
const THEMES = {
  dark: { label: "Classic dark", bg: ["#111111", "#111111"], fg: "#ffffff", sub: "#c4c4c8", acc: "#d9a856" },
  gold: { label: "Gold", bg: ["#2a2418", "#0d0d0f"], fg: "#ffffff", sub: "#d6cdb8", acc: "#efcd8c" },
  light: { label: "Clean light", bg: ["#fbfaf7", "#f1ece2"], fg: "#18181b", sub: "#52525b", acc: "#8f6a1a" },
} as const;
type Theme = keyof typeof THEMES;

const dateText = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

async function draw(cv: HTMLCanvasElement, fmt: Fmt, theme: Theme, c: Coupon, brand: string, storesText: string, link: string, logo: HTMLImageElement | null) {
  const F = FORMATS[fmt], T = THEMES[theme], W = F.w, H = F.h;
  const x = cv.getContext("2d");
  if (!x) return;
  cv.width = W;
  cv.height = H;
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, T.bg[0]);
  g.addColorStop(1, T.bg[1]);
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  if (theme !== "light") {
    const r = x.createRadialGradient(W * 0.85, H * 0.08, 0, W * 0.85, H * 0.08, W * 0.9);
    r.addColorStop(0, "rgba(217,168,86,.32)");
    r.addColorStop(1, "rgba(217,168,86,0)");
    x.fillStyle = r;
    x.fillRect(0, 0, W, H);
  }
  if (theme === "gold") {
    x.strokeStyle = "rgba(217,168,86,.55)";
    x.lineWidth = 4;
    x.strokeRect(36, 36, W - 72, H - 72);
  }
  const u = W / 1080, cx = W / 2, sq = fmt === "square";
  x.textAlign = "center";
  x.textBaseline = "middle";
  const family = getComputedStyle(document.body).fontFamily || "Arial, sans-serif";
  const font = (w: number, s: number, mono = false) => `${w} ${Math.round(s * u)}px ${mono ? "ui-monospace, Menlo, Consolas, monospace" : family}`;
  const [v, s] = couponValue(c);
  const code = c.shared_code ?? "";
  const vSize = (c.type === "product" ? 0.84 : 1) * (sq ? 150 : 250);
  const qs = (sq ? 190 : fmt === "story" ? 400 : 340) * u, pad = (sq ? 16 : 22) * u;
  x.font = font(600, sq ? 50 : 58, true);
  const cw = x.measureText(code).width + 90 * u, ch = (sq ? 90 : 104) * u;
  const rr = (X: number, Y: number, w: number, h: number, r: number) => {
    x.beginPath();
    x.moveTo(X + r, Y);
    x.arcTo(X + w, Y, X + w, Y + h, r);
    x.arcTo(X + w, Y + h, X, Y + h, r);
    x.arcTo(X, Y + h, X, Y, r);
    x.arcTo(X, Y, X + w, Y, r);
    x.closePath();
  };
  const qr = document.createElement("canvas");
  await QRCode.toCanvas(qr, link, { width: 512, margin: 0, errorCorrectionLevel: "M", color: { dark: "#111111", light: "#ffffff" } });
  const blocks: { h: number; d: (y: number) => void }[] = [
    {
      h: 80 * u,
      d: (y) => {
        x.textAlign = "left";
        x.font = font(700, 40);
        const tw = x.measureText(brand).width, total = 80 * u + 16 * u + tw, left = cx - total / 2;
        if (logo) {
          x.save();
          x.beginPath();
          x.arc(left + 40 * u, y, 40 * u, 0, Math.PI * 2);
          x.clip();
          x.drawImage(logo, left, y - 40 * u, 80 * u, 80 * u);
          x.restore();
        } else {
          x.fillStyle = T.acc;
          x.beginPath();
          x.arc(left + 40 * u, y, 40 * u, 0, Math.PI * 2);
          x.fill();
          x.fillStyle = theme === "light" ? "#fff" : "#111";
          x.font = font(800, 30);
          x.textAlign = "center";
          x.fillText(brand.slice(0, 2).toUpperCase(), left + 40 * u, y + 2 * u);
          x.textAlign = "left";
          x.font = font(700, 40);
        }
        x.fillStyle = T.fg;
        x.fillText(brand, left + 96 * u, y + 2 * u);
        x.textAlign = "center";
      },
    },
    { h: vSize * u * 0.9, d: (y) => ((x.fillStyle = T.acc), (x.font = font(800, vSize)), x.fillText(v, cx, y + 6 * u)) },
    { h: (sq ? 56 : 70) * u, d: (y) => ((x.fillStyle = T.fg), (x.font = font(700, sq ? 52 : 64)), x.fillText(s.toUpperCase(), cx, y)) },
    { h: (sq ? 50 : 60) * u, d: (y) => ((x.fillStyle = T.fg), (x.font = font(600, sq ? 40 : 46)), x.fillText(c.name, cx, y)) },
    { h: (sq ? 38 : 44) * u, d: (y) => ((x.fillStyle = T.sub), (x.font = font(400, sq ? 30 : 34)), x.fillText(`${c.min_spend ? `On bills over AED ${c.min_spend} · ` : ""}Until ${dateText(c.ends_on)}`, cx, y)) },
    {
      h: ch,
      d: (y) => {
        x.setLineDash([16 * u, 12 * u]);
        x.strokeStyle = T.acc;
        x.lineWidth = 4 * u;
        rr(cx - cw / 2, y - ch / 2, cw, ch, 20 * u);
        x.stroke();
        x.setLineDash([]);
        x.fillStyle = T.fg;
        x.font = font(600, sq ? 50 : 58, true);
        x.fillText(code, cx, y + 3 * u);
      },
    },
    {
      h: qs + pad * 2,
      d: (y) => {
        x.fillStyle = "#fff";
        rr(cx - qs / 2 - pad, y - qs / 2 - pad, qs + pad * 2, qs + pad * 2, 24 * u);
        x.fill();
        x.imageSmoothingEnabled = false;
        x.drawImage(qr, cx - qs / 2, y - qs / 2, qs, qs);
      },
    },
    { h: (sq ? 36 : 44) * u, d: (y) => ((x.fillStyle = T.sub), (x.font = font(500, sq ? 28 : 34)), x.fillText("Scan to see the offer and the code", cx, y)) },
    ...(sq ? [] : [{ h: 50 * u, d: (y: number) => ((x.fillStyle = T.fg), (x.font = font(700, 40)), x.fillText("Show this at the counter", cx, y)) }]),
    { h: 32 * u, d: (y) => ((x.fillStyle = T.sub), (x.font = font(400, 26)), x.fillText(storesText, cx, y)) },
  ];
  const margin = (sq ? 70 : 100) * u, total = blocks.reduce((n, b) => n + b.h, 0), gap = Math.max(10 * u, (H - margin * 2 - total) / (blocks.length - 1));
  let y = Math.max(margin, (H - total - gap * (blocks.length - 1)) / 2);
  for (const b of blocks) {
    b.d(y + b.h / 2);
    y += b.h + gap;
  }
}

export function ShareKit({ c, brandName, logoUrl, stores, onClose }: { c: Coupon; brandName: string; logoUrl: string | null; stores: { id: string; name: string }[]; onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [fmt, setFmt] = useState<Fmt>("story");
  const [theme, setTheme] = useState<Theme>("gold");
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);
  const [copied, setCopied] = useState(false);
  const storesText = c.outlet_ids.length ? stores.filter((s) => c.outlet_ids.includes(s.id)).map((s) => s.name).join(" · ") : `At all ${brandName} stores`;
  const link = typeof window !== "undefined" ? `${window.location.origin}/coupon/${c.id}` : `/coupon/${c.id}`;
  const caption = `${couponValue(c).join(" ")} at ${brandName}\nUse code ${c.shared_code} at the counter${c.min_spend ? ` on bills over AED ${c.min_spend}` : ""}.\nValid until ${dateText(c.ends_on)}. ${storesText}.`;

  useEffect(() => {
    if (!logoUrl) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => setLogo(img);
    img.src = logoUrl;
  }, [logoUrl]);
  const redraw = useCallback(async () => {
    if (ref.current) await draw(ref.current, fmt, theme, c, brandName, storesText, link, logo);
  }, [fmt, theme, c, brandName, storesText, link, logo]);
  useEffect(() => {
    void redraw();
    document.fonts?.ready.then(() => void redraw());
  }, [redraw]);

  const download = () => {
    const cv = ref.current;
    if (!cv) return;
    try {
      const a = document.createElement("a");
      a.href = cv.toDataURL("image/png");
      a.download = `${(c.shared_code ?? "coupon").toLowerCase()}-${fmt}.png`;
      a.click();
    } catch {
      // A logo from another site can block the download; draw again without it.
      setLogo(null);
    }
  };

  return (
    <Modal open onClose={onClose} title={`Share kit · ${c.name}`} wide>
      <div className="ly-kit">
        <div className="ly-stack" style={{ gap: 14 }}>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Size</label>
            <div className="wf-list">
              {(Object.keys(FORMATS) as Fmt[]).map((k) => (
                <button type="button" key={k} className={`ly-opt${fmt === k ? " on" : ""}`} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px" }} onClick={() => setFmt(k)}>
                  <i style={{ display: "block", width: FORMATS[k].icon[0], height: FORMATS[k].icon[1], border: "1.5px solid currentColor", borderRadius: 3, opacity: 0.7 }} />
                  <span>
                    <b style={{ display: "block" }}>{FORMATS[k].label}</b>
                    <small>{FORMATS[k].size}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Design</label>
            <div className="pill-tabs">
              {(Object.keys(THEMES) as Theme[]).map((k) => (
                <button type="button" key={k} className={`pill-tab${theme === k ? " active" : ""}`} onClick={() => setTheme(k)}>
                  {THEMES[k].label}
                </button>
              ))}
            </div>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Caption to post with it</label>
            <div className="ly-caption">{caption}</div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ marginTop: 8 }}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(caption);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1600);
                } catch {
                  /* clipboard blocked */
                }
              }}
            >
              <Icon name={copied ? "check" : "copy"} size={13} /> {copied ? "Copied" : "Copy caption"}
            </button>
          </div>
        </div>
        <div className="ly-kitstage">
          <canvas ref={ref} aria-label="Coupon design preview" />
        </div>
      </div>
      <div className="wf-modal-acts">
        <span className="wf-note wf-left" style={{ alignSelf: "center" }}>
          The QR opens this offer with its code.
        </span>
        <button type="button" className="btn btn-primary" onClick={download}>
          <Icon name="download" size={14} /> Download PNG
        </button>
      </div>
    </Modal>
  );
}
