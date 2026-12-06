"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/icons/Icon";
import { followerTierBands, MAX_FOLLOWER_TIERS, type FollowerTier } from "@/lib/follower-tiers";
import { resetFollowerTiers, saveFollowerTiers, type TierResult } from "@/app/admin/follower-tiers/actions";

// Admin → Influencer Tiers: one row per tier (name, the follower count it
// starts at, on/off). A tier runs up to where the next one starts, so only the
// start is typed. Everything is saved together with "Save changes".

type Row = { key: string; value: string | null; name: string; min: string; active: boolean };

const toRows = (tiers: FollowerTier[]): Row[] => tiers.map((t) => ({ key: t.value, value: t.value, name: t.name, min: String(t.min), active: t.active }));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function FollowerTiersManager({ initialTiers, usage }: { initialTiers: FollowerTier[]; usage: Record<string, number> }) {
  const [saved, setSaved] = useState(initialTiers);
  const [rows, setRows] = useState<Row[]>(() => toRows(initialTiers));
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [pending, startTransition] = useTransition();
  const [nextKey, setNextKey] = useState(1);

  const dirty = JSON.stringify(rows.map(({ value, name, min, active }) => ({ value, name: name.trim(), min: Number(min), active }))) !== JSON.stringify(saved.map((t) => ({ value: t.value, name: t.name, min: t.min, active: t.active })));

  // Live preview: what the brand will see, worked out from the rows as typed.
  const previewTiers: FollowerTier[] = rows
    .filter((r) => r.name.trim() && r.min.trim() !== "" && Number.isFinite(Number(r.min)))
    .map((r) => ({ value: r.key, name: r.name.trim(), min: Math.max(0, Math.round(Number(r.min))), active: r.active }));
  const bands = followerTierBands(previewTiers);
  const bandOf = (key: string) => bands.find((b) => b.value === key);

  const patch = (key: string, p: Partial<Row>) => {
    setMsg(null);
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  };

  const add = () => {
    if (rows.length >= MAX_FOLLOWER_TIERS) return setMsg({ text: `Up to ${MAX_FOLLOWER_TIERS} tiers.`, ok: false });
    const top = Math.max(0, ...rows.map((r) => Number(r.min) || 0));
    setRows((rs) => [...rs, { key: `new-${nextKey}`, value: null, name: "", min: String(top > 0 ? top * 2 : 1000), active: true }]);
    setNextKey((k) => k + 1);
    setMsg(null);
  };

  const finish = (result: TierResult, okText: string) => {
    if ("error" in result) return setMsg({ text: result.error, ok: false });
    setSaved(result.tiers);
    setRows(toRows(result.tiers));
    setMsg({ text: okText, ok: true });
  };

  const save = () =>
    startTransition(async () => {
      try {
        finish(await saveFollowerTiers(rows.map((r) => ({ value: r.value, name: r.name, min: r.min, active: r.active }))), "Saved. The new tiers show everywhere now.");
      } catch {
        setMsg({ text: "Couldn't save. Check your connection and try again.", ok: false });
      }
    });

  const reset = () =>
    startTransition(async () => {
      try {
        finish(await resetFollowerTiers(), "Back to the default tiers.");
      } catch {
        setMsg({ text: "Couldn't save. Check your connection and try again.", ok: false });
      }
      setConfirmReset(false);
    });

  const shown = bands.filter((b) => b.active);

  return (
    <div className="nch-layout">
      <div className="nch-main">
        <div className="card nch-list-card">
          <div className="tier-head">
            <span>Tier name</span>
            <span>Starts at (followers)</span>
            <span>Shows as</span>
            <span />
          </div>
          <div className="nch-list tier-list">
            {/* Rows stay where they are while typing; saving puts them in order. */}
            {rows.map((r) => {
              const band = bandOf(r.key);
              const used = r.value ? (usage[r.value] ?? 0) : 0;
              return (
                <div className={`nch-row tier-row${r.active ? "" : " off"}`} key={r.key}>
                  <input value={r.name} maxLength={40} placeholder="e.g. Elite" aria-label="Tier name" autoFocus={!r.value} onChange={(e) => patch(r.key, { name: e.target.value })} />
                  <input
                    value={r.min}
                    inputMode="numeric"
                    aria-label="Starts at followers"
                    onChange={(e) => patch(r.key, { min: e.target.value.replace(/[^\d]/g, "") })}
                  />
                  <div className="tier-shows">
                    <b>{band ? band.label : "—"}</b>
                    <small>{used ? `Used by ${plural(used, "campaign")}` : r.value ? "Not used yet" : "New tier"}</small>
                  </div>
                  <div className="nch-acts">
                    <button type="button" className={`tier-switch${r.active ? " on" : ""}`} role="switch" aria-checked={r.active} aria-label={r.active ? "Switch off" : "Switch on"} onClick={() => patch(r.key, { active: !r.active })}>
                      <i />
                    </button>
                    <button
                      type="button"
                      className="nch-link danger"
                      disabled={used > 0 || rows.length <= 1}
                      title={used > 0 ? "In use: switch it off instead" : undefined}
                      onClick={() => {
                        setMsg(null);
                        setRows((rs) => rs.filter((x) => x.key !== r.key));
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="tier-foot">
            <button type="button" className="btn btn-secondary btn-sm" onClick={add} disabled={pending || rows.length >= MAX_FOLLOWER_TIERS}>
              <Icon name="plus" size={13} /> Add tier
            </button>
            <span className="tier-foot-acts">
              {confirmReset ? (
                <>
                  <small>Go back to Starter, Nano, Micro, Mid, Macro and Mega?</small>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmReset(false)}>
                    Keep mine
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={reset} disabled={pending}>
                    Reset
                  </button>
                </>
              ) : (
                <button type="button" className="nch-link" onClick={() => setConfirmReset(true)}>
                  Reset to default
                </button>
              )}
              {dirty && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setRows(toRows(saved));
                    setMsg(null);
                  }}
                  disabled={pending}
                >
                  Undo changes
                </button>
              )}
              <button type="button" className="btn btn-gold btn-sm" onClick={save} disabled={pending || !dirty}>
                {pending ? "Saving…" : "Save changes"}
              </button>
            </span>
          </div>
          {msg && (
            <div className={`nch-msg tier-msg ${msg.ok ? "ok" : "err"}`} role="status">
              {msg.text}
            </div>
          )}
        </div>
        <p className="text-xs text-muted">
          A tier runs from its starting count up to where the next tier starts; the last one has no top. The first tier starts at 0. A switched-off tier can&apos;t be picked for new
          campaigns and leaves the Find Creators filters, but campaigns already using it keep it. A tier used by a campaign can&apos;t be deleted.
        </p>
      </div>

      <aside className="card nch-preview">
        <h3>What brands see</h3>
        <p>
          {shown.length} of {bands.length} tiers on, in the campaign form&apos;s Follower Requirement
        </p>
        <ul>
          {shown.map((b) => (
            <li key={b.value}>{b.label}</li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
