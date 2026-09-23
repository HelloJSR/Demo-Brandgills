"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "@/components/icons/Icon";

// Brand-panel illustration for login/register: a creator profile card in the
// middle, the social platforms BrandGills connects floating around it, plus
// an invite and a payout card — "discover → collaborate → get paid" at a
// glance. Designed on a fixed 560×340 canvas; the stage fills whatever space
// the panel has left and the canvas is scaled + centred to fit it, so big
// screens don't leave empty space and small ones never overlap the text.
// Sample content only.
const CANVAS_W = 560;
const CANVAS_H = 340;
const MAX_SCALE = 1.7;

const PLATFORM_TILES = [
  { key: "instagram", img: "/icons/instagram.png", label: "Instagram" },
  { key: "youtube", img: "/icons/youtube.png", label: "YouTube" },
  { key: "tiktok", img: "/icons/tiktok.png", label: "TikTok" },
  { key: "facebook", img: "/icons/facebook.png", label: "Facebook" },
] as const;

export function AuthStage() {
  const stageRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ scale: number; left: number; top: number } | null>(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const scale = Math.max(0.4, Math.min(width / CANVAS_W, height / CANVAS_H, MAX_SCALE));
      setFit({ scale, left: (width - CANVAS_W * scale) / 2, top: (height - CANVAS_H * scale) / 2 });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const canvasStyle: CSSProperties | undefined = fit
    ? { transform: `scale(${fit.scale})`, left: fit.left, top: fit.top }
    : { visibility: "hidden" };

  return (
    <div className="auth-stage" aria-hidden="true" ref={stageRef}>
      <div className="auth-stage-canvas" style={canvasStyle}>
        <span className="stage-ring r1" />
        <span className="stage-ring r2" />

        {PLATFORM_TILES.map((p) => (
          <span key={p.key} className={`stage-tile t-${p.key}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.img} alt="" />
          </span>
        ))}
        <span className="stage-tile t-x">𝕏</span>
        <span className="stage-tile t-linkedin">in</span>
        <span className="stage-tile t-snapchat">👻</span>

        <span className="stage-emoji e1">✨</span>
        <span className="stage-emoji e2">🎉</span>
        <span className="stage-emoji e3">💛</span>

        <div className="ahc ahc-invite">
          <span className="ahc-icon">
            <Icon name="collab" size={14} />
          </span>
          <div>
            <b>New collaboration</b>
            <span>A beauty brand invited you</span>
          </div>
        </div>

        <div className="ahc ahc-profile">
          <div className="ahc-avatar">AS</div>
          <div>
            <b>
              Ananya S. <Icon name="checkCircle" size={11} />
            </b>
            <span>Beauty · Dubai</span>
            <div className="ahc-stats">
              <em>124K</em> followers · <em>6.2%</em> ER
            </div>
            <div className="ahc-platforms">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icons/instagram.png" alt="" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icons/tiktok.png" alt="" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icons/youtube.png" alt="" />
            </div>
          </div>
        </div>

        <div className="ahc ahc-payout">
          <span className="ahc-icon success">
            <Icon name="wallet" size={14} />
          </span>
          <div>
            <b>Payment released</b>
            <span>AED 1,250 · escrow</span>
          </div>
        </div>
      </div>
    </div>
  );
}
