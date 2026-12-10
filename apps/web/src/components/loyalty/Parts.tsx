"use client";

import { useEffect, useRef } from "react";
import { Icon } from "@/components/icons/Icon";
import { couponDesc, couponValue, type Coupon } from "@/lib/loyalty/types";

// Small pieces shared by the Loyalty screens: the stamp card and the coupon ticket.

export function StampCard({ have, need, reward, who, fresh, celebrate }: { have: number; need: number; reward: string; who?: string; fresh?: number; celebrate?: boolean }) {
  const burstRef = useRef<HTMLDivElement>(null);
  const n = Math.min(have, need);
  useEffect(() => {
    const b = burstRef.current;
    if (!b || !celebrate || n < need) return;
    b.innerHTML = Array.from({ length: 22 }, (_, i) => {
      const a = (i / 22) * Math.PI * 2, d = 70 + Math.random() * 60;
      return `<i style="--x:${Math.cos(a) * d}px;--y:${Math.sin(a) * d}px;background:${i % 3 ? "#d9a856" : "#efcd8c"}"></i>`;
    }).join("");
  }, [celebrate, n, need]);
  return (
    <div className="ly-scard">
      <div className="h">
        <span className="lg">★</span>
        <div>
          <b>Stamp card</b>
          {who && <small>{who}</small>}
        </div>
        <span className="cnt">
          {n} / {need}
        </span>
      </div>
      <div className="ly-stamps" style={{ gridTemplateColumns: `repeat(${need <= 10 ? 5 : Math.ceil(need / 2)}, 1fr)` }}>
        {Array.from({ length: need }, (_, i) => {
          const on = i < n, last = i === need - 1;
          return (
            <span key={i} className={`ly-stamp${on ? " on" : ""}${!on && last ? " gift" : ""}${fresh === i ? " new" : ""}`}>
              <Icon name={on ? "check" : last ? "loyalty" : "star"} size={18} />
            </span>
          );
        })}
      </div>
      {n >= need ? (
        <div className="ready">🎉 {reward} is ready!</div>
      ) : (
        <div className="ft">
          {need - n} more {need - n === 1 ? "stamp" : "stamps"} for a <b style={{ color: "#efcd8c" }}>{reward}</b>
        </div>
      )}
      <div className="ly-burst" ref={burstRef} />
    </div>
  );
}

export function Ticket({ c, code }: { c: Pick<Coupon, "name" | "type" | "value" | "product" | "min_spend" | "ends_on" | "mode" | "shared_code">; code?: string | null }) {
  const [v, s] = couponValue(c);
  return (
    <div className="ly-ticket">
      <div className="l">
        <div>
          <div className="nm">{c.name || "Coupon name"}</div>
          <div className="ds">
            {couponDesc(c)}
            {c.min_spend ? ` · min. AED ${c.min_spend}` : ""}
          </div>
        </div>
        <div className="meta">
          <span className="cd ly-mono">{code ?? (c.mode === "shared" ? c.shared_code || "CODE" : "OWN-CODE")}</span>
          <span className="ds">Until {c.ends_on ? new Date(`${c.ends_on}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "…"}</span>
        </div>
      </div>
      <div className="r">
        <div>
          <b>{v}</b>
          <br />
          <small>{s}</small>
        </div>
      </div>
    </div>
  );
}

export function TierBadge({ name, index }: { name: string; index: number }) {
  return <span className={`ly-tier t${Math.min(2, index)}`}>{name}</span>;
}
