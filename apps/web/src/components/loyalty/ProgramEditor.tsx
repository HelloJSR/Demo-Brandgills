"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { deleteReward, saveProgram, saveReward } from "@/lib/actions/loyalty";
import { REWARD_ICONS, aed, pointsFor, stampsOn, tierOf, type LoyaltyProgram, type ProgramMode, type Reward } from "@/lib/loyalty/types";
import { StampCard, TierBadge } from "@/components/loyalty/Parts";
import { useFlash } from "@/components/wifi/useFlash";

const RIC: Record<string, IconName> = { cup: "star", gift: "loyalty", percent: "coin", star: "star" };
const MODES: { value: ProgramMode; label: string; sub: string; icon: IconName }[] = [
  { value: "points", label: "Points", sub: "Points for every AED. Good for bigger bills and many reward choices.", icon: "coin" },
  { value: "stamps", label: "Stamp card", sub: "One stamp per visit, the last one free. Simple for everyone.", icon: "star" },
  { value: "both", label: "Both", sub: "Stamps for regular visits, points for everything else.", icon: "loyalty" },
];

export function ProgramEditor({ initial, rewards, memberPoints, memberStamps, canEdit }: { initial: LoyaltyProgram; rewards: Reward[]; memberPoints: number[]; memberStamps: number[]; canEdit: boolean }) {
  const router = useRouter();
  const [flash, flashEl] = useFlash();
  const [confirm, confirmEl] = useConfirm();
  const [p, setP] = useState<LoyaltyProgram>(initial);
  const [dirty, setDirty] = useState(false);
  const [busy, start] = useTransition();
  const [bill, setBill] = useState("85");
  const [tryTier, setTryTier] = useState(0);
  const [demo, setDemo] = useState(Math.min(6, initial.stamps_need - 2));
  const [fresh, setFresh] = useState<number | undefined>();
  const [editing, setEditing] = useState<Reward | "new" | null>(null);

  const set = <K extends keyof LoyaltyProgram>(k: K, v: LoyaltyProgram[K]) => {
    setP((x) => ({ ...x, [k]: v }));
    setDirty(true);
  };
  const setTier = (i: number, k: "min" | "mult", v: number) => set("tiers", p.tiers.map((t, j) => (j === i ? { ...t, [k]: v } : t)));
  const n = (v: string) => Math.max(0, Number(v) || 0);
  const tierLife = p.tiers[tryTier].min;
  const got = pointsFor(p, tierLife, Number(bill) || 0);
  const cheapest = rewards.filter((r) => r.active).sort((a, b) => a.points - b.points)[0];

  return (
    <div className="ly-stack">
      <div className="card wf-card">
        <div className="wf-card-h">
          <div>
            <h3>How members collect</h3>
            <p>Points, a stamp card, or both. Many cafés find stamps easier for guests to understand.</p>
          </div>
          <button type="button" role="switch" aria-checked={p.active} aria-label="Loyalty program on or off" className={`wf-switch${p.active ? " on" : ""}`} disabled={!canEdit} onClick={() => set("active", !p.active)} title={p.active ? "Program is on" : "Program is paused"} />
        </div>
        <div className="ly-choice">
          {MODES.map((m) => (
            <button type="button" key={m.value} className={`ly-opt${p.mode === m.value ? " on" : ""}`} disabled={!canEdit} onClick={() => set("mode", m.value)}>
              <span className="wf-tile">
                <Icon name={m.icon} size={16} />
              </span>
              <b>{m.label}</b>
              <small>{m.sub}</small>
            </button>
          ))}
        </div>
        {!p.active && <p className="wf-note">The program is paused: members keep their points, but nothing new is added.</p>}
      </div>

      {stampsOn(p) && (
        <div className="card wf-card">
          <div className="wf-card-h">
            <div>
              <h3>Stamp card</h3>
              <p>Members see this on their wallet card. The last circle is the reward.</p>
            </div>
          </div>
          <div className="ly-grid2" style={{ gridTemplateColumns: "minmax(0,1fr) 340px" }}>
            <div>
              <div className="wf-two">
                <div className="field">
                  <label>Stamps for the reward</label>
                  <CustomSelect value={String(p.stamps_need)} onChange={(v) => set("stamps_need", Number(v))} options={[5, 6, 8, 10, 12].map((x) => ({ value: String(x), label: `${x} stamps (${x}th one free)` }))} ariaLabel="Stamps needed" />
                </div>
                <div className="field">
                  <label htmlFor="ly_srew">Reward</label>
                  <input id="ly_srew" type="text" value={p.stamps_reward} maxLength={60} disabled={!canEdit} onChange={(e) => set("stamps_reward", e.target.value)} />
                </div>
              </div>
              <div className="field">
                <label>A stamp is given</label>
                <div className="pill-tabs">
                  <button type="button" className={`pill-tab${p.stamp_rule === "visit" ? " active" : ""}`} disabled={!canEdit} onClick={() => set("stamp_rule", "visit")}>
                    Once per visit
                  </button>
                  <button type="button" className={`pill-tab${p.stamp_rule === "bill" ? " active" : ""}`} disabled={!canEdit} onClick={() => set("stamp_rule", "bill")}>
                    For a bill over AED {p.stamp_min_bill}
                  </button>
                </div>
              </div>
              {p.stamp_rule === "bill" && (
                <div className="field">
                  <label htmlFor="ly_smin">Minimum bill for a stamp (AED)</label>
                  <input id="ly_smin" type="number" min={1} value={p.stamp_min_bill} disabled={!canEdit} onChange={(e) => set("stamp_min_bill", n(e.target.value) || 1)} style={{ maxWidth: 160 }} />
                </div>
              )}
              <div className="ly-calc">
                Members with stamps now: <b>{memberStamps.filter((s) => s > 0).length}</b> · reward ready for <b>{memberStamps.filter((s) => s >= p.stamps_need).length}</b> · 1–2 stamps away:{" "}
                <b>{memberStamps.filter((s) => s < p.stamps_need && s >= p.stamps_need - 2).length}</b>
              </div>
            </div>
            <div className="ly-stack" style={{ gap: 10 }}>
              <StampCard have={demo} need={p.stamps_need} reward={p.stamps_reward || "Reward"} fresh={fresh} celebrate={fresh !== undefined} />
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    const cur = demo >= p.stamps_need ? 0 : demo;
                    setFresh(cur);
                    setDemo(cur + 1);
                  }}
                >
                  <Icon name="plus" size={13} /> Try: add a stamp
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setFresh(undefined);
                    setDemo(0);
                  }}
                >
                  Start again
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="ly-grid2 even">
        <div className="ly-stack">
          <div className="card wf-card">
            <div className="wf-card-h">
              <div>
                <h3>How members earn points</h3>
                <p>Added at the counter, and the visit bonus when they log in to your WiFi</p>
              </div>
            </div>
            <div>
              {(
                [
                  ["per_aed", "Points for every AED spent", "e.g. 1 point per AED 1", "per AED", 0.5],
                  ["visit_bonus", "Bonus for each visit", "Once a day: at the counter or when they log in to the WiFi", "points", 1],
                  ["signup_bonus", "Joining bonus", "When someone becomes a member", "points", 1],
                  ["birthday_bonus", "Birthday bonus", "On the birthday from the WiFi form", "points", 1],
                  ["expiry_months", "Points expire after", "0 = points never expire", "months", 1],
                ] as [keyof LoyaltyProgram, string, string, string, number][]
              ).map(([k, l, s, u, step]) => (
                <div className="ly-rule" key={k}>
                  <div>
                    <b>{l}</b>
                    <small>{s}</small>
                  </div>
                  <input type="number" min={0} step={step} value={p[k] as number} disabled={!canEdit} aria-label={l} onChange={(e) => set(k, n(e.target.value) as never)} />
                  <span className="ly-unit">{u}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="card wf-card">
            <div className="wf-card-h">
              <div>
                <h3>Levels</h3>
                <p>Members move up as they collect points, and earn faster</p>
              </div>
            </div>
            <div className="ly-tiers">
              {p.tiers.map((t, i) => (
                <div className="ly-tc" key={t.name}>
                  <TierBadge name={t.name} index={i} />
                  <small>From (lifetime points)</small>
                  <input type="number" min={0} value={t.min} disabled={!canEdit || i === 0} aria-label={`${t.name} starts at`} onChange={(e) => setTier(i, "min", n(e.target.value))} />
                  <small>Points speed</small>
                  <input type="number" min={1} step={0.05} value={t.mult} disabled={!canEdit} aria-label={`${t.name} points speed`} onChange={(e) => setTier(i, "mult", Math.max(1, Number(e.target.value) || 1))} />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="ly-stack">
          <div className="card wf-card">
            <div className="wf-card-h">
              <div>
                <h3>Rewards</h3>
                <p>What members can get with their points</p>
              </div>
              {canEdit && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing("new")}>
                  <Icon name="plus" size={13} /> Add reward
                </button>
              )}
            </div>
            <div className="wf-list">
              {rewards.length === 0 && <div className="wf-empty">No rewards yet. A free coffee for 100 points is a good start.</div>}
              {rewards.map((r) => (
                <div className={`wf-row${r.active ? "" : " off"}`} key={r.id}>
                  <span className="wf-tile">
                    <Icon name={RIC[r.icon] ?? "loyalty"} size={15} />
                  </span>
                  <span className="wf-row-main">
                    <b>{r.name}</b>
                    <small>
                      {memberPoints.filter((x) => x >= r.points).length} members can get this now{r.cost ? ` · costs you about ${aed(r.cost)}` : ""}
                    </small>
                  </span>
                  <span className="ly-pts">{r.points} pts</span>
                  {canEdit && (
                    <>
                      <button type="button" className="icon-btn" aria-label={`Edit ${r.name}`} onClick={() => setEditing(r)}>
                        <Icon name="edit" size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Remove ${r.name}`}
                        onClick={async () => {
                          if (await confirm({ title: `Remove ${r.name}?`, message: "Members can't pick it any more. Points already used stay used.", confirmLabel: "Remove", tone: "danger", icon: "trash" }))
                            start(async () => {
                              const res = await deleteReward(r.id);
                              if (res.ok) {
                                flash(res.message ?? "Removed");
                                router.refresh();
                              } else flash(res.error, "bad");
                            });
                        }}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="card wf-card">
            <div className="wf-card-h">
              <div>
                <h3>Try it</h3>
                <p>What a member earns for one bill</p>
              </div>
            </div>
            <div className="wf-two">
              <div className="field">
                <label htmlFor="ly_tb">Bill (AED)</label>
                <input id="ly_tb" type="number" min={0} value={bill} onChange={(e) => setBill(e.target.value)} />
              </div>
              <div className="field">
                <label>Level</label>
                <CustomSelect value={String(tryTier)} onChange={(v) => setTryTier(Number(v))} options={p.tiers.map((t, i) => ({ value: String(i), label: t.name }))} ariaLabel="Level" />
              </div>
            </div>
            <div className="ly-calc">
              A <b>{p.tiers[tryTier].name}</b> member paying <b>{aed(Number(bill) || 0)}</b> gets{" "}
              <b>{Math.floor((Number(bill) || 0) * p.per_aed)}</b> points{p.tiers[tryTier].mult !== 1 ? ` × ${p.tiers[tryTier].mult}` : ""} + <b>{p.visit_bonus}</b> visit bonus = <b className="g">{got} points</b>.
              {cheapest && got > 0 && (
                <>
                  <br />
                  About <b>{Math.ceil(cheapest.points / got)}</b> visits like this for a <b>{cheapest.name}</b>.
                </>
              )}
            </div>
            <p className="wf-note">Level for a member with {tierLife} lifetime points: {tierOf(p, tierLife).name}.</p>
          </div>
        </div>
      </div>

      {canEdit && (
        <div className="wf-savebar">
          <span>{dirty ? "You have changes that aren't saved yet." : "All changes saved."}</span>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!dirty || busy}
            onClick={() =>
              start(async () => {
                const r = await saveProgram(p);
                if (r.ok) {
                  setDirty(false);
                  flash(r.message ?? "Saved");
                  router.refresh();
                } else flash(r.error, "bad");
              })
            }
          >
            {busy ? "Saving…" : "Save program"}
          </button>
        </div>
      )}

      <RewardModal
        key={editing === "new" ? "new" : editing?.id ?? "none"}
        reward={editing}
        onClose={() => setEditing(null)}
        onSaved={(m) => {
          setEditing(null);
          flash(m);
          router.refresh();
        }}
      />
      {flashEl}
      {confirmEl}
    </div>
  );
}

function RewardModal({ reward, onClose, onSaved }: { reward: Reward | "new" | null; onClose: () => void; onSaved: (m: string) => void }) {
  const r = reward && reward !== "new" ? reward : null;
  const [name, setName] = useState(r?.name ?? "");
  const [points, setPoints] = useState(String(r?.points ?? 100));
  const [cost, setCost] = useState(String(r?.cost ?? ""));
  const [icon, setIcon] = useState(r?.icon ?? "gift");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  return (
    <Modal open={!!reward} onClose={onClose} title={r ? "Edit reward" : "Add a reward"}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const res = await saveReward({ id: r?.id, name, points: Number(points), cost: Number(cost) || 0, icon });
            if (res.ok) onSaved(res.message ?? "Saved");
            else setError(res.error);
          });
        }}
      >
        <div className="field">
          <label htmlFor="ly_rn">Reward</label>
          <input id="ly_rn" type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. Free smoothie" autoFocus />
        </div>
        <div className="wf-two">
          <div className="field">
            <label htmlFor="ly_rp">Points needed</label>
            <input id="ly_rp" type="number" min={1} value={points} onChange={(e) => setPoints(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="ly_rc">What it costs you (AED, optional)</label>
            <input id="ly_rc" type="number" min={0} step="0.5" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="e.g. 6" />
            <div className="hint">Used for the &quot;is it paying off&quot; numbers.</div>
          </div>
        </div>
        <div className="field">
          <label>Icon</label>
          <div className="ly-chips">
            {REWARD_ICONS.map((ic) => (
              <button type="button" key={ic} className={`ly-chip${icon === ic ? " on" : ""}`} onClick={() => setIcon(ic)} aria-label={ic}>
                <Icon name={RIC[ic] ?? "loyalty"} size={14} />
              </button>
            ))}
          </div>
        </div>
        {error && <div className="form-err mb-12">{error}</div>}
        <div className="wf-modal-acts">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : r ? "Save" : "Add reward"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
