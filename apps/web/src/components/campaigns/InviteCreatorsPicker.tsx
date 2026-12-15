"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { Icon } from "@/components/icons/Icon";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";
import { fmtNumber } from "@/lib/format";
import type { DiscoveryCreator } from "@/lib/discovery-types";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

export function InviteCreatorsPicker({
  creators,
  availableCredits,
  unlockCost,
  selected,
  onChange,
}: {
  creators: DiscoveryCreator[];
  availableCredits: number;
  /** Credits per newly-unlocked creator (admin-configured). */
  unlockCost: number;
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    if (!search.trim()) return creators;
    const q = search.toLowerCase();
    return creators.filter((c) => `${c.full_name ?? ""} ${c.categories.join(" ")} ${c.location ?? ""} ${c.primaryPlatform ?? ""}`.toLowerCase().includes(q));
  }, [creators, search]);

  function toggle(id: string) {
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  }

  const newUnlockCount = creators.filter((c) => selected.includes(c.id) && !c.unlocked).length;
  const creditsNeeded = newUnlockCount * unlockCost;

  return (
    <div className="invite-picker">
      {selected.map((id) => (
        <input type="hidden" name="invited_creator_ids" value={id} key={id} />
      ))}

      {creators.length === 0 ? (
        <div className="hint">No public creator profiles available to invite yet.</div>
      ) : (
        <>
          <input
            type="text"
            className="invite-picker-search"
            placeholder="Search creators by name, category, platform or location"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <FieldSuggest kind="creator_search" />
          <div className="invite-picker-list">
            {filtered.length === 0 ? (
              <div className="text-sm text-muted" style={{ padding: 14 }}>
                No creators match this search.
              </div>
            ) : (
              filtered.map((c) => {
                const checked = selected.includes(c.id);
                return (
                  <label className={`invite-picker-row${checked ? " checked" : ""}`} key={c.id}>
                    <input type="checkbox" checked={checked} onChange={() => toggle(c.id)} />
                    <div className={`avatar sz-36 disco-avatar${c.verified ? " verified" : ""}`}>
                      {c.avatar_url ? <Image src={c.avatar_url} alt="" fill sizes="36px" /> : <Icon name="creators" size={16} />}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="fw-600 text-sm flex items-center gap-6">
                        {c.name_locked && <Icon name="lock" size={11} className="name-lock" />}
                        {c.full_name || "Creator"}
                        {c.verified && <VerifiedBadge size={13} title="Verified creator" />}
                        {!c.unlocked && <span className="badge badge-neutral">Unlock</span>}
                      </div>
                      <div className="text-xs text-muted">
                        {c.categories[0] || c.primaryPlatform || "—"} · {c.location || "—"} · {fmtNumber(c.followers)} followers
                      </div>
                    </div>
                  </label>
                );
              })
            )}
          </div>
          {creditsNeeded > availableCredits && (
            <div className="auth-error mt-8" role="alert">
              Not enough credits: unlocking {newUnlockCount} new creator{newUnlockCount === 1 ? "" : "s"} costs {creditsNeeded} credits ({unlockCost} each) and you have {availableCredits}. Buy credits in My Credits, or untick a creator marked “Unlock”.
            </div>
          )}
          <div className="hint mt-8">
            {selected.length} creator{selected.length === 1 ? "" : "s"} selected
            {newUnlockCount > 0 && ` · ${creditsNeeded} credits needed to unlock ${newUnlockCount} new creator${newUnlockCount === 1 ? "" : "s"}`}
            {" · "}
            {availableCredits} credits available
          </div>
        </>
      )}
    </div>
  );
}
