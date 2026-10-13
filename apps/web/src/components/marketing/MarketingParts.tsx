import type { ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";
import type { CampaignStatus } from "@/lib/marketing-data";
import { fillPreview } from "./marketing-templates";

// Small visual parts for the Marketing Automation cards.

/** The curve drawn (faded) while a tile has no data yet, so the card keeps its look. */
const SAMPLE = [2, 4, 3, 6, 8, 9, 13];

/** Smooth sparkline with a soft fill; takes its colour from the card. With no data it draws a faded sample curve. */
export function Sparkline({ values: real, width = 84, height = 30 }: { values: number[]; width?: number; height?: number }) {
  const sample = real.every((v) => v === 0);
  const values = sample ? SAMPLE : real;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const flat = max === min;
  const pts = values.map((v, i) => [(i / Math.max(1, values.length - 1)) * width, flat ? height - 6 : height - 4 - ((v - min) / span) * (height - 8)] as const);
  const r = (n: number) => Math.round(n * 10) / 10;
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${r(x)},${r(y)}`).join(" ");
  const last = pts[pts.length - 1];
  return (
    <svg className={`mca-spark${sample ? " sample" : ""}`} viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden>
      {sample && <title>Sample graph. Your real trend appears after your first send.</title>}
      <path d={`${line} L${width},${height} L0,${height} Z`} className="mca-spark-fill" />
      <path d={line} className="mca-spark-line" />
      <circle cx={r(last[0])} cy={r(last[1])} r="2.4" className="mca-spark-dot" />
    </svg>
  );
}

/** A WhatsApp-style message bubble inside a tiny phone frame. */
export function PhonePreview({ text, brandName, label = "Business account" }: { text: string; brandName: string; label?: string }) {
  return (
    <div className="mca-phone" aria-label="WhatsApp message preview">
      <div className="mca-phone-bar">
        <span className="mca-phone-av">{brandName.slice(0, 1).toUpperCase()}</span>
        <span>
          <b>{brandName}</b>
          <small>{label}</small>
        </span>
      </div>
      <div className="mca-phone-body">
        <div className="mca-bubble">
          <p>{fillPreview(text, brandName)}</p>
          <em>Now ✓✓</em>
        </div>
      </div>
    </div>
  );
}

/** An inbox row, the way the e-mail will look to the reader. */
export function InboxPreview({ subject, preview, brandName, time = "Now" }: { subject: string; preview: string; brandName: string; time?: string }) {
  return (
    <div className="mca-inbox" aria-label="E-mail preview">
      <span className="mca-inbox-dot" aria-hidden />
      <span className="mca-inbox-av">{brandName.slice(0, 1).toUpperCase()}</span>
      <div className="mca-inbox-txt">
        <b>{brandName}</b>
        <strong>{fillPreview(subject, brandName)}</strong>
        <small>{fillPreview(preview, brandName)}</small>
      </div>
      <time>{time}</time>
    </div>
  );
}

const STATUS_LABEL: Record<CampaignStatus, string> = { queued: "Queued", sent: "Sent", failed: "Failed", cancelled: "Cancelled" };

export function StatusPill({ status }: { status: CampaignStatus }) {
  return (
    <span className={`mca-pill is-${status}`}>
      <i aria-hidden /> {STATUS_LABEL[status]}
    </span>
  );
}

export function Warn({ children }: { children: ReactNode }) {
  return (
    <div className="mca-warn">
      <Icon name="warning" size={14} /> {children}
    </div>
  );
}
