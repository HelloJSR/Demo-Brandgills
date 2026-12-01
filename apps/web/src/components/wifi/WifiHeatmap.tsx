"use client";

import { useMemo, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import type { HeatRow } from "@/lib/wifi/data";
import { uiZoom } from "@/lib/ui-zoom";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAYL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const hl = (h: number) => (h === 0 || h === 24 ? "12 AM" : h === 12 ? "12 PM" : h < 12 ? `${h} AM` : `${h - 12} PM`);
const hs = (h: number) => (h === 0 ? "12a" : h === 12 ? "12p" : h < 12 ? `${h}a` : `${h - 12}p`);
/** Monday = 0 … Sunday = 6, from a "YYYY-MM-DD" day. */
const dow = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;

/**
 * "When guests come": WiFi logins by weekday and hour, per store, for the last
 * 4 or 12 weeks. Values are logins per week (the total divided by the weeks).
 */
export function WifiHeatmap({ rows, outlets, cut4, cut12 }: { rows: HeatRow[]; outlets: { id: string; name: string }[]; cut4: string; cut12: string }) {
  const [store, setStore] = useState("all");
  const [weeks, setWeeks] = useState<4 | 12>(4);
  const [sel, setSel] = useState<{ d: number; h: number } | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);

  const grid = useMemo(() => {
    const cut = weeks === 4 ? cut4 : cut12;
    const v = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
    const ret = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
    for (const r of rows) {
      if (r.day < cut || (store !== "all" && r.outlet_id !== store)) continue;
      v[dow(r.day)][r.hour] += r.visits;
      ret[dow(r.day)][r.hour] += r.returning;
    }
    const per = (n: number) => Math.round((n / weeks) * 10) / 10;
    return { v: v.map((r) => r.map(per)), ret: ret.map((r) => r.map(per)) };
  }, [rows, store, weeks, cut4, cut12]);

  const flat = grid.v.flatMap((r, d) => r.map((v, h) => ({ d, h, v })));
  const max = Math.max(0, ...flat.map((x) => x.v));
  const firstHour = Math.min(7, ...flat.filter((x) => x.v > 0).map((x) => x.h));
  const hours = Array.from({ length: 24 - firstHour }, (_, i) => i + firstHour);
  const top = [...flat].filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const peak = new Set(top.slice(0, 3).map((x) => `${x.d}-${x.h}`));
  const best: typeof top = [];
  for (const x of top) {
    if (best.length >= 4) break;
    if (!best.some((b) => b.d === x.d && Math.abs(b.h - x.h) <= 1)) best.push(x);
  }
  const quiet = max > 0 ? flat.filter((x) => x.h >= 10 && x.h <= 20).sort((a, b) => a.v - b.v)[0] : null;
  const fmt = (n: number) => (n >= 10 ? Math.round(n) : n).toLocaleString("en-US");
  const bg = (v: number) => (v <= 0 || max <= 0 ? "var(--wf-heat0)" : `rgba(217, 168, 86, ${(0.08 + Math.pow(v / max, 1.6) * 0.92).toFixed(2)})`);

  const selV = sel ? grid.v[sel.d][sel.h] : 0;
  const selR = sel ? grid.ret[sel.d][sel.h] : 0;
  const selText = !sel
    ? ""
    : selV >= max * 0.7 && max > 0
      ? "One of your busiest hours: make sure the WiFi and staff are ready."
      : selV <= max * 0.25
        ? "A quiet hour: a small offer here can bring more people in."
        : "A normal hour for your store.";

  return (
    <div className="wf-heatwrap" id="wf-heat">
      <div className="card wf-card">
        <div className="wf-card-h">
          <div>
            <h3>When guests come</h3>
            <p>WiFi logins by day and hour. Darker gold means busier. Click a square for details.</p>
          </div>
          <div className="wf-heat-ctrls">
            {outlets.length > 1 && (
              <div className="pill-tabs">
                {[{ id: "all", name: "All stores" }, ...outlets].map((o) => (
                  <button key={o.id} type="button" className={`pill-tab${store === o.id ? " active" : ""}`} onClick={() => (setStore(o.id), setSel(null))}>
                    {o.name}
                  </button>
                ))}
              </div>
            )}
            <div className="pill-tabs">
              {([4, 12] as const).map((w) => (
                <button key={w} type="button" className={`pill-tab${weeks === w ? " active" : ""}`} onClick={() => setWeeks(w)}>
                  {w} weeks
                </button>
              ))}
            </div>
          </div>
        </div>
        {max <= 0 ? (
          <div className="wf-empty">Busy times show here after the first WiFi logins{store !== "all" ? " at this store" : ""}.</div>
        ) : (
          <>
            <div className="wf-heat-scroll">
              <div className="wf-heat" style={{ gridTemplateColumns: `34px repeat(${hours.length}, minmax(18px, 1fr))` }} onMouseLeave={() => setTip(null)}>
                <span />
                {hours.map((h) => (
                  <span className="wf-heat-hl" key={h}>
                    {hs(h)}
                  </span>
                ))}
                {DAYS.map((d, di) => (
                  <div className="wf-heat-row" key={d} style={{ display: "contents" }}>
                    <span className="wf-heat-dl">{d}</span>
                    {hours.map((h) => {
                      const v = grid.v[di][h];
                      const k = `${di}-${h}`;
                      return (
                        <button
                          key={k}
                          type="button"
                          className={`wf-cell${peak.has(k) ? " peak" : ""}${sel?.d === di && sel.h === h ? " sel" : ""}`}
                          style={{ background: bg(v) }}
                          aria-label={`${DAYL[di]} ${hl(h)}: about ${fmt(v)} logins a week`}
                          onClick={() => setSel({ d: di, h })}
                          onMouseMove={(e) => setTip({ x: e.clientX / uiZoom(), y: e.clientY / uiZoom(), text: `${DAYL[di]} · ${hl(h)}\nAbout ${fmt(v)} logins a week` })}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
            <div className="wf-heat-legend">
              Quiet
              {[0, 0.25, 0.5, 0.75, 1].map((a) => (
                <span key={a} style={{ background: a === 0 ? "var(--wf-heat0)" : `rgba(217, 168, 86, ${a})` }} />
              ))}
              Busy
            </div>
            {sel && (
              <div className="wf-heat-sel">
                <b>
                  {DAYL[sel.d]}, {hl(sel.h)} – {hl(sel.h + 1)}
                </b>{" "}
                · about <b>{fmt(selV)}</b> login{selV === 1 ? "" : "s"} a week, <b>{fmt(selR)}</b> of them returning guests. {selText}
              </div>
            )}
          </>
        )}
      </div>

      <div className="card wf-card">
        <div className="wf-card-h">
          <div>
            <h3>Best times</h3>
            <p>The busiest hours, worked out from the map</p>
          </div>
        </div>
        {best.length === 0 ? (
          <div className="wf-empty">Nothing yet.</div>
        ) : (
          <div className="wf-best">
            {best.map((x, i) => (
              <div className="wf-bt" key={`${x.d}-${x.h}`}>
                <span className="wf-rk">{i + 1}</span>
                <div>
                  <b>
                    {DAYL[x.d]}, {hl(x.h)} – {hl(x.h + 1)}
                  </b>
                  <small>About {fmt(x.v)} logins a week</small>
                </div>
                <span className="wf-bar">
                  <i style={{ width: `${(x.v / max) * 100}%` }} />
                </span>
              </div>
            ))}
          </div>
        )}
        {quiet && (
          <div className="wf-bt quiet">
            <span className="wf-tile">
              <Icon name="clock" size={16} />
            </span>
            <div>
              <b>
                Quietest time: {DAYL[quiet.d]}s around {hl(quiet.h)}
              </b>
              <small>A good time for a &quot;happy hour&quot; offer to bring people in.</small>
            </div>
          </div>
        )}
      </div>
      {tip && (
        <div className="wf-heat-tip" style={{ left: Math.min(tip.x + 14, (typeof window !== "undefined" ? window.innerWidth / uiZoom() : 1200) - 210), top: tip.y + 14 }}>
          {tip.text.split("\n").map((l, i) => (i ? <div key={i}>{l}</div> : <b key={i}>{l}</b>))}
        </div>
      )}
    </div>
  );
}
