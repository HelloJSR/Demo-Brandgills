"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { PlatformBadge } from "@/components/creator/PlatformBadge";
import { fmtNumber } from "@/lib/format";
import type { EngagementSnapshot } from "@/lib/social-performance-data";

const RANGES = ["7D", "30D", "6M", "1Y"] as const;
type Range = (typeof RANGES)[number];
const RANGE_DAYS: Record<Range, number> = { "7D": 7, "30D": 30, "6M": 182, "1Y": 365 };

interface MonthPoint {
  monthKey: string;
  label: string;
  avgEngagement: number;
}

export function SocialPerformanceCard({
  snapshots,
  accounts,
}: {
  snapshots: EngagementSnapshot[];
  accounts: { platform: string; followers: number; engagement: number }[];
}) {
  const [range, setRange] = useState<Range>("6M");

  const monthly = useMemo(() => {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - RANGE_DAYS[range]);
    const byMonth = new Map<string, { label: string; sum: number; count: number }>();
    for (const s of snapshots) {
      const d = new Date(s.captured_at);
      if (d < cutoff) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = d.toLocaleDateString("en-US", { month: "short" });
      const entry = byMonth.get(key) ?? { label, sum: 0, count: 0 };
      entry.sum += Number(s.engagement);
      entry.count += 1;
      byMonth.set(key, entry);
    }
    return Array.from(byMonth.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([monthKey, v]): MonthPoint => ({ monthKey, label: v.label, avgEngagement: Math.round((v.sum / v.count) * 100) / 100 }));
  }, [snapshots, range]);

  const avgEngagement = monthly.length > 0 ? Math.round((monthly.reduce((s, m) => s + m.avgEngagement, 0) / monthly.length) * 100) / 100 : 0;
  const deltaPct =
    monthly.length >= 2 ? Math.round((monthly[monthly.length - 1].avgEngagement - monthly[monthly.length - 2].avgEngagement) * 10) / 10 : null;
  const bestMonth = monthly.length > 0 ? monthly.reduce((best, m) => (m.avgEngagement > best.avgEngagement ? m : best)) : null;
  const totalReach = accounts.reduce((s, a) => s + a.followers, 0);
  const maxEngagement = monthly.length > 0 ? Math.max(...monthly.map((m) => m.avgEngagement), 0.1) : 0.1;

  return (
    <div className="card performance-card">
      <div className="card-header performance-header">
        <div>
          <div className="performance-title">
            <h3>Social Performance</h3>
            <span className="live-badge">
              <i /> Live
            </span>
          </div>
          <p>Engagement health across connected channels</p>
        </div>
        <div className="performance-actions">
          <div className="view-toggle">
            {RANGES.map((r) => (
              <button type="button" key={r} className={range === r ? "active" : ""} onClick={() => setRange(r)}>
                {r}
              </button>
            ))}
          </div>
          <Link prefetch={false} href="/creator/reports" className="card-link">
            View report <Icon name="chevronRight" size={12} />
          </Link>
        </div>
      </div>

      <div className="sp-stats">
        <div>
          <span>Average engagement</span>
          <div className="sp-stat-row">
            <b>{avgEngagement}%</b>
            {deltaPct !== null && (
              <span className={`sp-delta ${deltaPct >= 0 ? "up" : "down"}`}>
                <Icon name={deltaPct >= 0 ? "trendUp" : "trendDown"} size={10} /> {Math.abs(deltaPct)}%
              </span>
            )}
          </div>
        </div>
        <div>
          <span>Best month</span>
          <b>{bestMonth ? bestMonth.label : "—"}</b>
          {bestMonth && <small>{bestMonth.avgEngagement}% engagement</small>}
        </div>
        <div>
          <span>Total reach</span>
          <b>{fmtNumber(totalReach)}</b>
          <small>
            Across {accounts.length} channel{accounts.length === 1 ? "" : "s"}
          </small>
        </div>
        <div>
          <span>Channels connected</span>
          <b>{accounts.length}</b>
        </div>
      </div>

      {monthly.length === 0 ? (
        <div className="sp-empty">
          <Icon name="reports" size={20} />
          <p>No engagement history in this range yet. Tracking started when this feature shipped — check back after your next sync.</p>
        </div>
      ) : (
        <div className="bar-chart sp-bar-chart">
          {monthly.map((m) => (
            <div className="bc-col" key={m.monthKey}>
              <span className="bc-value">{m.avgEngagement}%</span>
              <div className="bc-bar gold" style={{ height: `${Math.max((m.avgEngagement / maxEngagement) * 100, 6)}%` }} />
              <span className="bc-label">{m.label}</span>
            </div>
          ))}
        </div>
      )}

      <div className="sp-footer">
        <div className="sp-legend">
          <span className="sp-legend-swatch" /> Engagement rate
        </div>
        <div className="sp-channels">
          {accounts.slice(0, 3).map((a) => (
            <span className="sp-channel-icon" key={a.platform}>
              <PlatformBadge name={a.platform} iconOnly />
            </span>
          ))}
          {accounts.length > 3 && <span className="sp-channel-more">+{accounts.length - 3}</span>}
          <span className="text-xs text-muted">
            {accounts.length} channel{accounts.length === 1 ? "" : "s"} connected
          </span>
        </div>
      </div>
    </div>
  );
}
