"use client";

import { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { initialsOf, fmtNumber } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import type { DiscoveryCreator } from "@/lib/discovery-types";

export const MAX_COMPARE = 4;

/** Sticky tray of creators picked for comparison. */
export function CompareTray({ creators, onRemove, onClear, onOpen }: { creators: DiscoveryCreator[]; onRemove: (id: string) => void; onClear: () => void; onOpen: () => void }) {
  if (creators.length === 0) return null;
  return (
    <div className="cmp-tray" role="region" aria-label="Compare creators">
      <div className="cmp-tray-list">
        {creators.map((c) => (
          <span className="cmp-chip" key={c.id}>
            <span className="avatar sz-28 disco-avatar">{c.avatar_url ? <Image src={c.avatar_url} alt="" fill sizes="28px" /> : initialsOf(c.full_name || "Creator")}</span>
            <b>{c.full_name || "Creator"}</b>
            <button type="button" onClick={() => onRemove(c.id)} aria-label={`Remove ${c.full_name ?? "creator"}`}>
              <Icon name="close" size={11} />
            </button>
          </span>
        ))}
        {creators.length < MAX_COMPARE && <span className="cmp-hint">Add up to {MAX_COMPARE}</span>}
      </div>
      <div className="cmp-tray-actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onClear}>
          Clear
        </button>
        <button type="button" className="btn btn-gold btn-sm" onClick={onOpen} disabled={creators.length < 2}>
          Compare {creators.length}
        </button>
      </div>
    </div>
  );
}

type Row = { label: string; value: (c: DiscoveryCreator) => string | number; best?: "max" | "min"; num?: (c: DiscoveryCreator) => number | null };

/** Side-by-side comparison; the best value in each numeric row is highlighted. */
export function CompareModal({ creators, country, onClose }: { creators: DiscoveryCreator[]; country: string | null; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const rows: Row[] = [
    { label: "Followers", value: (c) => fmtNumber(c.followers), best: "max", num: (c) => c.followers },
    { label: "Engagement", value: (c) => `${c.engagement}%`, best: "max", num: (c) => c.engagement },
    { label: "Est. engagements / post", value: (c) => fmtNumber(Math.round((c.followers * c.engagement) / 100)), best: "max", num: (c) => (c.followers * c.engagement) / 100 },
    { label: "Rating", value: (c) => (c.ratingCount > 0 ? `${c.rating} ★ (${c.ratingCount})` : "—"), best: "max", num: (c) => (c.ratingCount > 0 ? c.rating : null) },
    { label: "Starting rate", value: (c) => (c.price_from ? fmtCurrencyLocalized(c.price_from, country) : "—"), best: "min", num: (c) => c.price_from },
    {
      label: "Cost per 1K followers",
      value: (c) => (c.price_from && c.followers ? fmtCurrencyLocalized(c.price_from / (c.followers / 1000), country) : "—"),
      best: "min",
      num: (c) => (c.price_from && c.followers ? c.price_from / (c.followers / 1000) : null),
    },
    { label: "Primary platform", value: (c) => c.primaryPlatform || "—" },
    { label: "All platforms", value: (c) => c.platforms.join(", ") || "—" },
    { label: "Niche", value: (c) => c.categories.join(", ") || "—" },
    { label: "Location", value: (c) => c.location || "—" },
    { label: "Languages", value: (c) => c.languages.join(", ") || "—" },
    { label: "Availability", value: (c) => c.availability },
    { label: "Verified", value: (c) => (c.verified ? "Yes" : "No") },
  ];

  const bestOf = (r: Row) => {
    if (!r.best || !r.num) return null;
    const vals = creators.map((c) => r.num!(c)).filter((v): v is number => v != null && v > 0);
    if (vals.length < 2) return null;
    return r.best === "max" ? Math.max(...vals) : Math.min(...vals);
  };

  return (
    <div className="cmp-overlay" role="dialog" aria-modal="true" aria-label="Compare creators" onClick={onClose}>
      <div className="cmp-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cmp-head">
          <h3>
            <Icon name="grid" size={16} /> Compare creators
          </h3>
          <button type="button" className="cmp-close" onClick={onClose} aria-label="Close">
            <Icon name="close" size={14} />
          </button>
        </div>
        <div className="cmp-scroll">
          <table className="cmp-table">
            <thead>
              <tr>
                <th />
                {creators.map((c) => (
                  <th key={c.id}>
                    <span className={`avatar sz-48 disco-avatar${c.verified ? " verified" : ""}`}>
                      {c.avatar_url ? <Image src={c.avatar_url} alt="" fill sizes="48px" /> : initialsOf(c.full_name || "Creator")}
                    </span>
                    <b>{c.full_name || "Creator"}</b>
                    <small>{c.unlocked && c.username ? `@${c.username.replace(/^@+/, "")}` : "Locked"}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const best = bestOf(r);
                return (
                  <tr key={r.label}>
                    <td>{r.label}</td>
                    {creators.map((c) => (
                      <td key={c.id} className={best != null && r.num!(c) === best ? "best" : ""}>
                        {r.value(c)}
                      </td>
                    ))}
                  </tr>
                );
              })}
              <tr>
                <td />
                {creators.map((c) => (
                  <td key={c.id}>
                    {c.unlocked ? (
                      <Link href={`/brand/collaborations/new?creator=${c.username ?? ""}`} className="btn btn-gold btn-sm">
                        <Icon name="send" size={12} /> Send offer
                      </Link>
                    ) : (
                      <span className="text-muted text-sm">Unlock to send an offer</span>
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
