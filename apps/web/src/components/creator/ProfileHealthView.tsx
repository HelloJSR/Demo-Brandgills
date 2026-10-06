"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons/Icon";
import type { HealthCheck, HealthStatus, ProfileHealth } from "@/lib/profile-health";

// Creator → Reports → Profile Health. A hero with the score gauge and the
// grade milestones, quick wins worth the most points, the full checklist by
// area (filterable), and how the profile card looks to a brand right now.

export interface BrandPreview {
  name: string;
  avatarUrl: string | null;
  niche: string | null;
  location: string | null;
  followers: string | null;
  price: string | null;
  verified: boolean;
  available: boolean;
}

const CHECK_ICON: Record<string, IconName> = {
  photo: "image",
  cover: "image",
  bio: "edit",
  about: "agreement",
  niche: "target",
  languages: "globe",
  location: "discovery",
  socials: "social",
  ownership: "shield",
  fresh: "refresh",
  verified: "shield",
  packages: "wallet",
  described: "agreement",
  price: "wallet",
  availability: "clock",
  public: "eye",
  portfolio: "image",
  audience: "users",
  certs: "star",
  kit: "mediakit",
};

/** Rough minutes each fix takes — shown so the work feels doable. */
const MINUTES: Record<string, number> = {
  photo: 1,
  cover: 2,
  bio: 2,
  about: 5,
  niche: 1,
  languages: 1,
  location: 1,
  socials: 3,
  ownership: 3,
  fresh: 1,
  verified: 5,
  packages: 5,
  described: 3,
  price: 1,
  availability: 1,
  public: 1,
  portfolio: 5,
  audience: 3,
  certs: 2,
  kit: 1,
};

const GRADES = [
  { from: 0, label: "Getting started" },
  { from: 40, label: "Needs work" },
  { from: 65, label: "Good" },
  { from: 85, label: "Excellent" },
];

const STATUS_LABEL: Record<HealthStatus, string> = { done: "Done", warn: "Needs work", missing: "Missing" };
const credit = (s: HealthStatus) => (s === "done" ? 1 : s === "warn" ? 0.5 : 0);

function Gauge({ score }: { score: number }) {
  // A 240° arc, gold gradient, with the score in the middle.
  const r = 78;
  const cx = 100;
  const cy = 100;
  const start = (150 * Math.PI) / 180;
  const sweep = (240 * Math.PI) / 180;
  const pt = (a: number) => [Math.round((cx + r * Math.cos(a)) * 10) / 10, Math.round((cy + r * Math.sin(a)) * 10) / 10];
  const [x0, y0] = pt(start);
  const [x1, y1] = pt(start + sweep);
  const len = r * sweep;
  const arc = `M ${x0} ${y0} A ${r} ${r} 0 1 1 ${x1} ${y1}`;
  return (
    <div className="phv-gauge">
      <svg viewBox="0 0 200 172" aria-hidden>
        <defs>
          <linearGradient id="phv-g" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--color-gold)" stopOpacity="0.55" />
            <stop offset="100%" stopColor="var(--color-gold)" />
          </linearGradient>
        </defs>
        <path d={arc} className="phv-gauge-bg" />
        <path d={arc} className="phv-gauge-fg" stroke="url(#phv-g)" strokeDasharray={`${((score / 100) * len).toFixed(1)} ${len.toFixed(1)}`} />
      </svg>
      <div className="phv-gauge-num">
        <b>{score}</b>
        <span>out of 100</span>
      </div>
    </div>
  );
}

function MiniRing({ value }: { value: number }) {
  const R = 15;
  const C = 2 * Math.PI * R;
  return (
    <svg viewBox="0 0 40 40" width="40" height="40" className="phv-mini" aria-hidden>
      <circle cx="20" cy="20" r={R} className="phv-mini-bg" />
      <circle cx="20" cy="20" r={R} className="phv-mini-fg" strokeDasharray={`${((value / 100) * C).toFixed(1)} ${C.toFixed(1)}`} transform="rotate(-90 20 20)" />
      <text x="20" y="24" textAnchor="middle">
        {value}
      </text>
    </svg>
  );
}

export function ProfileHealthView({ health, preview }: { health: ProfileHealth; preview?: BrandPreview }) {
  const [group, setGroup] = useState<string>("all");
  const [filter, setFilter] = useState<"todo" | "all" | "done">("todo");

  const all = health.groups.flatMap((g) => g.checks.map((c) => ({ ...c, group: g.key })));
  const totalWeight = all.reduce((n, c) => n + c.weight, 0) || 1;
  const gain = (c: HealthCheck) => Math.max(1, Math.round(((c.weight * (1 - credit(c.status))) / totalWeight) * 100));
  const open = all.filter((c) => c.status !== "done");
  const pointsLeft = open.reduce((n, c) => n + gain(c), 0);
  const minutesLeft = open.reduce((n, c) => n + (MINUTES[c.key] ?? 2), 0);
  const nextGrade = GRADES.find((g) => g.from > health.score);
  const wins = [...open].sort((a, b) => gain(b) - gain(a) || (MINUTES[a.key] ?? 2) - (MINUTES[b.key] ?? 2)).slice(0, 3);

  const list = all
    .filter((c) => group === "all" || c.group === group)
    .filter((c) => (filter === "all" ? true : filter === "done" ? c.status === "done" : c.status !== "done"))
    .sort((a, b) => (a.status === "done" ? 1 : 0) - (b.status === "done" ? 1 : 0) || gain(b) - gain(a));

  return (
    <div className="phv">
      {/* ---- Hero ---- */}
      <section className="phv-hero">
        <Gauge score={health.score} />
        <div className="phv-hero-main">
          <span className="phv-eyebrow">
            <Icon name="shield" size={12} /> Profile Health
          </span>
          <h2>
            Your profile is <em>{health.grade}</em>
          </h2>
          <p>
            {nextGrade
              ? `${nextGrade.from - health.score} more points to reach “${nextGrade.label}”. Brands shortlist complete, trusted profiles first.`
              : "Top marks — your profile is complete and trusted. Keep your stats synced and add new work as you go."}
          </p>
          <div className="phv-scale" aria-hidden>
            {GRADES.map((g, i) => {
              const to = GRADES[i + 1]?.from ?? 100;
              return (
                <div key={g.label} className={`phv-scale-seg${health.score >= g.from ? " is-reached" : ""}${health.grade === g.label ? " is-current" : ""}`} style={{ flex: to - g.from }}>
                  <i />
                  <span>{g.label}</span>
                </div>
              );
            })}
            <b className="phv-scale-pin" style={{ left: `${health.score}%` }} />
          </div>
        </div>
        <div className="phv-stats">
          <div>
            <Icon name="checkCircle" size={16} />
            <b>
              {health.done}
              <small>/{health.total}</small>
            </b>
            <span>Checks done</span>
          </div>
          <div>
            <Icon name="trendUp" size={16} />
            <b>+{pointsLeft}</b>
            <span>Points available</span>
          </div>
          <div>
            <Icon name="clock" size={16} />
            <b>~{minutesLeft}m</b>
            <span>Time to fix all</span>
          </div>
        </div>
      </section>

      {/* ---- Quick wins ---- */}
      {wins.length > 0 && (
        <section className="phv-wins">
          <div className="phv-sec-head">
            <div>
              <span className="phv-eyebrow">
                <Icon name="rocket" size={12} /> Quick wins
              </span>
              <h3>Biggest boost for the least effort</h3>
            </div>
          </div>
          <div className="phv-wins-grid">
            {wins.map((w, i) => (
              <article key={w.key} className="phv-win">
                <div className="phv-win-top">
                  <span className="phv-win-ic">
                    <Icon name={CHECK_ICON[w.key] ?? "checkCircle"} size={18} />
                  </span>
                  <span className="phv-win-rank">#{i + 1}</span>
                </div>
                <b>{w.label}</b>
                <p>{w.detail}</p>
                <div className="phv-win-foot">
                  <span className="phv-pill gold">+{gain(w)} pts</span>
                  <span className="phv-pill">
                    <Icon name="clock" size={11} /> ~{MINUTES[w.key] ?? 2} min
                  </span>
                  <Link href={w.href} className="btn btn-gold btn-sm">
                    {w.cta}
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <div className="phv-body">
        {/* ---- Checklist ---- */}
        <section className="phv-checklist">
          <div className="phv-groups" role="tablist" aria-label="Areas">
            <button type="button" role="tab" aria-selected={group === "all"} className={group === "all" ? "active" : ""} onClick={() => setGroup("all")}>
              <MiniRing value={health.score} />
              <span>
                <b>Everything</b>
                <small>{open.length} to fix</small>
              </span>
            </button>
            {health.groups.map((g) => {
              const left = g.checks.filter((c) => c.status !== "done").length;
              return (
                <button type="button" role="tab" key={g.key} aria-selected={group === g.key} className={group === g.key ? "active" : ""} onClick={() => setGroup(g.key)}>
                  <MiniRing value={g.score} />
                  <span>
                    <b>{g.title}</b>
                    <small>{left ? `${left} to fix` : "All done"}</small>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="phv-list-head">
            <b>{group === "all" ? "All checks" : health.groups.find((g) => g.key === group)?.title}</b>
            <div className="phv-seg" role="group" aria-label="Show">
              {(["todo", "all", "done"] as const).map((f) => (
                <button type="button" key={f} className={filter === f ? "active" : ""} onClick={() => setFilter(f)}>
                  {f === "todo" ? "To fix" : f === "all" ? "All" : "Done"}
                </button>
              ))}
            </div>
          </div>

          {list.length === 0 ? (
            <div className="phv-empty">
              <Icon name="checkCircle" size={26} />
              <b>{filter === "todo" ? "Nothing left to fix here" : "Nothing here yet"}</b>
              <small>{filter === "todo" ? "This area is in great shape." : "Complete a few checks and they show up here."}</small>
            </div>
          ) : (
            <ul className="phv-items">
              {list.map((c) => (
                <li key={c.key} className={`is-${c.status}`}>
                  <span className="phv-item-ic">
                    <Icon name={CHECK_ICON[c.key] ?? "checkCircle"} size={16} />
                  </span>
                  <span className="phv-item-main">
                    <span className="phv-item-title">
                      <b>{c.label}</b>
                      <span className={`phv-status is-${c.status}`}>{STATUS_LABEL[c.status]}</span>
                    </span>
                    <small>{c.detail}</small>
                  </span>
                  {c.status !== "done" ? (
                    <span className="phv-item-act">
                      <span className="phv-pill gold">+{gain(c)} pts</span>
                      <Link href={c.href} className="phv-fix">
                        {c.cta} <Icon name="chevronRight" size={11} />
                      </Link>
                    </span>
                  ) : (
                    <span className="phv-done">
                      <Icon name="check" size={13} />
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* ---- How brands see you ---- */}
        <aside className="phv-aside">
          {preview && (
            <div className="phv-card">
              <div className="phv-card-head">
                <Icon name="eye" size={13} /> How brands see you
              </div>
              <div className="phv-preview">
                <div className="phv-pv-cover" />
                <div className="phv-pv-body">
                  <span className={`phv-pv-avatar${preview.avatarUrl ? "" : " is-empty"}`} style={preview.avatarUrl ? { backgroundImage: `url('${preview.avatarUrl}')` } : undefined}>
                    {!preview.avatarUrl && <Icon name="image" size={16} />}
                  </span>
                  <b>
                    {preview.name}
                    {preview.verified && (
                      <span className="phv-tick" title="Verified">
                        <Icon name="check" size={9} />
                      </span>
                    )}
                  </b>
                  <span className={preview.niche ? "" : "is-gap"}>{preview.niche ?? "No niche added"}</span>
                  <span className={preview.location ? "" : "is-gap"}>
                    <Icon name="discovery" size={11} /> {preview.location ?? "No city added"}
                  </span>
                  <div className="phv-pv-stats">
                    <div className={preview.followers ? "" : "is-gap"}>
                      <b>{preview.followers ?? "—"}</b>
                      <small>Followers</small>
                    </div>
                    <div className={preview.price ? "" : "is-gap"}>
                      <b>{preview.price ?? "—"}</b>
                      <small>From</small>
                    </div>
                  </div>
                  <span className={`phv-pv-avail${preview.available ? "" : " is-off"}`}>{preview.available ? "Available for work" : "Not taking work"}</span>
                </div>
              </div>
              <p className="phv-card-note">Dashed fields are what brands can&apos;t see yet.</p>
            </div>
          )}
          <div className="phv-card">
            <div className="phv-card-head">
              <Icon name="info" size={13} /> Why it matters
            </div>
            <ul className="phv-tips">
              <li>
                <b>Discovery</b> ranks complete, verified profiles higher.
              </li>
              <li>
                <b>Rate cards</b> let brands book you without back-and-forth.
              </li>
              <li>
                <b>Fresh stats</b> keep your reach and engagement accurate.
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
