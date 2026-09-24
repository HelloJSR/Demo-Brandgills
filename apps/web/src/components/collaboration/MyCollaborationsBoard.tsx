"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Icon, type IconName } from "@/components/icons/Icon";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate, initialsOf } from "@/lib/format";
import type { MyCollabGroup, MyCollabItem } from "@/lib/my-collaborations-data";

const TABS: { key: MyCollabGroup; label: string; icon: IconName; empty: string }[] = [
  { key: "invites", label: "Invites", icon: "mail", empty: "No brand invites right now — keep your media kit fresh so brands find you." },
  { key: "applied", label: "Applied", icon: "send", empty: "You haven't applied to anything that's still waiting on a brand." },
  { key: "active", label: "Active", icon: "collab", empty: "No collaborations in progress." },
  { key: "completed", label: "Completed", icon: "checkCircle", empty: "Completed collaborations will show up here." },
  { key: "declined", label: "Declined", icon: "close", empty: "Nothing declined or cancelled." },
];

// Creator → My Collaborations: invites, applications, active deals,
// completed and declined in one place.
export function MyCollaborationsBoard({ items, initialTab, country }: { items: MyCollabItem[]; initialTab: MyCollabGroup; country: string | null }) {
  const [tab, setTab] = useState<MyCollabGroup>(initialTab);
  const [q, setQ] = useState("");

  const counts = useMemo(() => {
    const c: Record<MyCollabGroup, number> = { invites: 0, applied: 0, active: 0, completed: 0, declined: 0 };
    for (const i of items) c[i.group] += 1;
    return c;
  }, [items]);

  const query = q.trim().toLowerCase();
  const list = items.filter((i) => i.group === tab && (!query || `${i.title} ${i.brandName} ${i.platform ?? ""}`.toLowerCase().includes(query)));
  const active = TABS.find((t) => t.key === tab)!;

  return (
    <div className="mc">
      <div className="mc-toolbar">
        <div className="mc-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              className={`mc-tab${tab === t.key ? " active" : ""}`}
              onClick={() => setTab(t.key)}
            >
              <Icon name={t.icon} size={14} />
              {t.label}
              <span className={`mc-count${t.key === "invites" && counts.invites > 0 ? " hot" : ""}`}>{counts[t.key]}</span>
            </button>
          ))}
        </div>
        <div className="mc-search">
          <Icon name="search" size={14} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search brands or collaborations…" aria-label="Search collaborations" />
        </div>
      </div>

      {list.length === 0 ? (
        <div className="mc-empty">
          <span className="mc-empty-ic">
            <Icon name={active.icon} size={22} />
          </span>
          <b>{query ? "No matches" : `No ${active.label.toLowerCase()} collaborations`}</b>
          <p>{query ? "Try a different search." : active.empty}</p>
          {!query && (tab === "invites" || tab === "applied") && (
            <Link href="/creator/campaigns" className="cs-btn cs-btn-gold cs-btn-sm">
              Find collaborations
            </Link>
          )}
        </div>
      ) : (
        <div className="mc-grid">
          {list.map((i) => (
            <Link href={i.href} className={`mc-card group-${i.group}`} key={i.key}>
              <div className="mc-cover" style={i.coverUrl ? { backgroundImage: `url('${i.coverUrl}')` } : undefined}>
                <span className={`mc-status group-${i.group}`}>{i.statusLabel}</span>
                {i.platform && <span className="mc-platform">{i.platform}</span>}
              </div>
              <div className="mc-body">
                <div className="mc-brand">
                  <span className="cs-ring md">
                    <span className="cs-ring-in">
                      <span className="cs-ph">
                        {i.brandAvatarUrl ? <Image src={i.brandAvatarUrl} alt="" fill sizes="44px" /> : initialsOf(i.brandName)}
                      </span>
                    </span>
                  </span>
                  <span>{i.brandName}</span>
                </div>
                <h3>{i.title}</h3>
                <div className="mc-meta">
                  <span>
                    <Icon name="calendar" size={12} /> {i.group === "applied" ? "Applied" : "Started"} {fmtDate(i.date)}
                  </span>
                  {i.deadline && (
                    <span>
                      <Icon name="clock" size={12} /> {i.group === "applied" ? "Closes" : "Due"} {fmtDate(i.deadline)}
                    </span>
                  )}
                </div>
                <div className="mc-foot">
                  <div>
                    <small>{i.amountLabel}</small>
                    <b className="cs-gold">{i.amount ? fmtCurrencyLocalized(i.amount, country) : "—"}</b>
                  </div>
                  <span className={`cs-btn cs-btn-sm ${i.group === "invites" ? "cs-btn-gold" : "cs-btn-soft"}`}>
                    {i.cta} <Icon name="chevronRight" size={12} />
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
