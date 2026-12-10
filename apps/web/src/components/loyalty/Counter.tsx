"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import {
  addPurchase,
  addStamp,
  checkAtCounter,
  deleteStaff,
  giveReward,
  giveStampReward,
  joinMember,
  redeemCoupon,
  saveStaff,
  undoLedger,
  undoRedemption,
  verifyPin,
  type CheckResult,
} from "@/lib/actions/loyalty";
import { aed, couponDesc, discountOf, needsBill, pointsFor, stampsOn, tierOf, type LoyaltyProgram, type Member, type Reward } from "@/lib/loyalty/types";
import { StampCard, Ticket, TierBadge } from "@/components/loyalty/Parts";
import { useFlash } from "@/components/wifi/useFlash";

type Done = { text: string; undo: { kind: "redemption"; id: string } | { kind: "ledger"; ids: string[] } | null; at: number };

/** Two short tones and a buzz: good or not, without looking at the screen. */
function beep(ok: boolean) {
  try {
    const W = window as unknown as { __bgAudio?: AudioContext; webkitAudioContext?: typeof AudioContext };
    const A = (W.__bgAudio ??= new (window.AudioContext || W.webkitAudioContext!)());
    const t = A.currentTime;
    (ok ? [880, 1320] : [220, 180]).forEach((f, i) => {
      const o = A.createOscillator(), g = A.createGain();
      o.type = ok ? "sine" : "square";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.12);
      g.gain.exponentialRampToValueAtTime(ok ? 0.18 : 0.08, t + i * 0.12 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.12 + 0.16);
      o.connect(g).connect(A.destination);
      o.start(t + i * 0.12);
      o.stop(t + i * 0.12 + 0.18);
    });
    navigator.vibrate?.(ok ? 60 : [80, 60, 80]);
  } catch {
    /* sound not allowed */
  }
}

/** The counter flow, used both on the page and full-screen in staff mode. */
function useCounter(program: LoyaltyProgram, outletId: string | null, staffName: string | null, onDone: (msg: string) => void, onError: (msg: string) => void) {
  const router = useRouter();
  const [res, setRes] = useState<CheckResult | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [fresh, setFresh] = useState<number | undefined>();
  const [busy, start] = useTransition();

  const check = (code: string, sound = false) =>
    start(async () => {
      const r = await checkAtCounter(code, outletId);
      setDone(null);
      setFresh(undefined);
      setRes(r);
      if (sound) beep(r.kind !== "bad");
    });
  const finish = (text: string, undo: Done["undo"], sound = false) => {
    setDone({ text, undo, at: Date.now() });
    setRes(null);
    if (sound) beep(true);
    onDone(text);
    router.refresh();
  };
  const memberStep = (fn: () => Promise<{ ok: true; member: Member; ledgerIds: string[]; note: string } | { ok: false; error: string }>, sound = false, keepMember = true) =>
    start(async () => {
      const before = res?.kind === "member" ? res.member.stamps : undefined;
      const r = await fn();
      if (!r.ok) {
        if (sound) beep(false);
        return onError(r.error);
      }
      if (keepMember) {
        setRes({ kind: "member", member: r.member });
        setFresh(before !== undefined && r.member.stamps > before ? before : undefined);
        setDone({ text: r.note, undo: { kind: "ledger", ids: r.ledgerIds }, at: Date.now() });
        if (sound) beep(true);
        onDone(r.note);
        router.refresh();
      } else finish(r.note, { kind: "ledger", ids: r.ledgerIds }, sound);
    });
  const redeem = (bill: number, sound = false) => {
    if (res?.kind !== "coupon") return;
    const { coupon, codeId, code } = res;
    start(async () => {
      const r = await redeemCoupon({ couponId: coupon.id, codeId, outletId, bill, staff: staffName });
      if (!r.ok) {
        if (sound) beep(false);
        return onError(r.error);
      }
      finish(`${coupon.name}${r.discount ? ` · ${aed(r.discount)} off` : ""} · ${code}`, { kind: "redemption", id: r.id }, sound);
    });
  };
  const undo = () => {
    if (!done?.undo) return;
    const u = done.undo;
    start(async () => {
      const r = u.kind === "redemption" ? await undoRedemption(u.id) : await undoLedger(u.ids);
      if (r.ok) {
        setDone(null);
        setRes(null);
        onDone(r.message ?? "Undone");
        router.refresh();
      } else onError(r.error);
    });
  };
  const join = (mobile: string, name: string) =>
    start(async () => {
      const r = await joinMember(mobile, name, outletId);
      if (r.ok) {
        setRes({ kind: "member", member: r.member });
        onDone(r.message ?? "Member added");
        router.refresh();
      } else onError(r.error);
    });
  return { res, setRes, done, setDone, fresh, busy, check, redeem, undo, join, memberStep, program, outletId, staffName };
}

function UndoButton({ done, onUndo, busy }: { done: Done; onUndo: () => void; busy: boolean }) {
  const [left, setLeft] = useState(() => Math.max(0, 120 - Math.floor((Date.now() - done.at) / 1000)));
  useEffect(() => {
    const t = setInterval(() => setLeft(Math.max(0, 120 - Math.floor((Date.now() - done.at) / 1000))), 1000);
    return () => clearInterval(t);
  }, [done.at]);
  if (!done.undo || left <= 0) return null;
  return (
    <button type="button" className="btn btn-secondary" onClick={onUndo} disabled={busy}>
      <Icon name="refresh" size={14} /> Undo ({Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")})
    </button>
  );
}

export function Counter({ program, rewards, stores, staff, canEdit, canManageStaff }: { program: LoyaltyProgram; rewards: Reward[]; stores: { id: string; name: string }[]; staff: { id: string; name: string; active: boolean }[]; canEdit: boolean; canManageStaff: boolean }) {
  const [flash, flashEl] = useFlash();
  const [outlet, setOutlet] = useState(stores[0]?.id ?? "");
  const [code, setCode] = useState("");
  const [bill, setBill] = useState("");
  const [newName, setNewName] = useState("");
  const [staffMode, setStaffMode] = useState(false);
  const k = useCounter(program, outlet || null, null, (m) => flash(m), (e) => flash(e, "bad"));
  const storeName = stores.find((s) => s.id === outlet)?.name;

  if (!canEdit) return <div className="card wf-card">Your role can view Loyalty but can&apos;t use the counter. Ask a workspace admin for editor access.</div>;

  return (
    <div className="ly-stack">
      <div className="ly-counter">
        <div className="card wf-card">
          <div className="wf-card-h">
            <div>
              <h3>Scan or type</h3>
              <p>A coupon code, or the member&apos;s mobile for points</p>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setStaffMode(true)} disabled={!staff.length} title={staff.length ? "" : "Add a staff member below first"}>
              <Icon name="qr" size={13} /> Staff mode
            </button>
          </div>
          {stores.length > 0 ? (
            <div className="field" style={{ marginBottom: 0 }}>
              <label>You are at</label>
              <CustomSelect value={outlet} onChange={setOutlet} options={stores.map((s) => ({ value: s.id, label: s.name }))} ariaLabel="Store" icon="building" />
            </div>
          ) : (
            <p className="wf-note">Add your stores under WiFi Marketing → Outlets so coupons can be limited to a store.</p>
          )}
          <div className="ly-scan">
            <span>Type or paste the code below</span>
          </div>
          <form
            className="ly-codein"
            onSubmit={(e) => {
              e.preventDefault();
              setBill("");
              k.check(code);
            }}
          >
            <input type="text" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code or mobile" autoComplete="off" aria-label="Coupon code or mobile" />
            <button type="submit" className="btn btn-primary" disabled={k.busy || !code.trim()}>
              Check
            </button>
          </form>
        </div>

        <div>
          {k.done && !k.res && (
            <div className="ly-result ok">
              <div className="hd">
                <span className="bigic">
                  <Icon name="check" size={24} />
                </span>
                <div>
                  <h3>Done</h3>
                  <p>{k.done.text}</p>
                </div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <UndoButton done={k.done} onUndo={k.undo} busy={k.busy} />
                <button type="button" className="btn btn-primary" onClick={() => (k.setDone(null), setCode(""))}>
                  Next customer
                </button>
              </div>
            </div>
          )}
          {!k.res && !k.done && (
            <div className="ly-result">
              <div className="wf-empty">Check a code to see if it&apos;s good, used, expired or for another store{storeName ? ` (you are at ${storeName})` : ""}.</div>
            </div>
          )}
          {k.res?.kind === "bad" && (
            <div className="ly-result bad">
              <div className="hd">
                <span className="bigic">
                  <Icon name="close" size={24} />
                </span>
                <div>
                  <h3>{k.res.title}</h3>
                  <p>{k.res.why}</p>
                </div>
              </div>
              <button type="button" className="btn btn-secondary" onClick={() => k.setRes(null)}>
                Check another
              </button>
            </div>
          )}
          {k.res?.kind === "coupon" &&
            (() => {
              const c = k.res.coupon, b = Number(bill) || 0, off = discountOf(c, b), short = needsBill(c) && b < c.min_spend;
              return (
                <div className="ly-result ok">
                  <div className="hd">
                    <span className="bigic">
                      <Icon name="check" size={24} />
                    </span>
                    <div>
                      <h3>Good to use</h3>
                      <p>
                        {c.name}
                        {k.res.member ? ` · for ${k.res.member.name || "a member"}` : ""}
                      </p>
                    </div>
                  </div>
                  <Ticket c={c} code={k.res.code} />
                  {needsBill(c) ? (
                    <>
                      <div className="field" style={{ marginBottom: 0 }}>
                        <label htmlFor="ct_bill">Bill (AED)</label>
                        <input id="ct_bill" type="number" min={0} value={bill} onChange={(e) => setBill(e.target.value)} placeholder={c.min_spend ? `At least ${c.min_spend}` : "e.g. 60"} />
                      </div>
                      <dl className="ly-sum">
                        <dt>Discount</dt>
                        <dd>− {aed(off)}</dd>
                        <dt>Guest pays</dt>
                        <dd className="ly-tot">{aed(Math.max(0, b - off))}</dd>
                      </dl>
                      {short && <div className="form-err">The bill must be at least AED {c.min_spend} for this coupon.</div>}
                    </>
                  ) : (
                    <dl className="ly-sum">
                      <dt>Give the guest</dt>
                      <dd className="ly-tot">{couponDesc(c)}</dd>
                    </dl>
                  )}
                  <div style={{ display: "flex", gap: 8 }}>
                    <button type="button" className="btn btn-primary" disabled={k.busy || short || (needsBill(c) && !b)} onClick={() => k.redeem(b)}>
                      <Icon name="check" size={14} /> Redeem now
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={() => k.setRes(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              );
            })()}
          {k.res?.kind === "new" && (
            <div className="ly-result">
              <div className="hd">
                <span className="bigic" style={{ background: "rgba(217,168,86,.12)", color: "var(--gold-ink)" }}>
                  <Icon name="users" size={22} />
                </span>
                <div>
                  <h3>Not a member yet</h3>
                  <p>+{k.res.mobile} can join now{program.signup_bonus ? ` and get ${program.signup_bonus} points` : ""}.</p>
                </div>
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="ct_nn">Name (optional)</label>
                <input id="ct_nn" type="text" value={newName} maxLength={80} onChange={(e) => setNewName(e.target.value)} />
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn btn-primary" disabled={k.busy} onClick={() => k.res?.kind === "new" && k.join(k.res.mobile, newName)}>
                  <Icon name="plus" size={14} /> Add as member
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => k.setRes(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
          {k.res?.kind === "member" && <MemberPanel k={k} program={program} rewards={rewards} bill={bill} setBill={setBill} />}
        </div>
      </div>

      {canManageStaff && <StaffList staff={staff} onMsg={(m, bad) => flash(m, bad ? "bad" : "ok")} />}
      {staffMode && <StaffMode program={program} rewards={rewards} stores={stores} initialOutlet={outlet} onExit={() => setStaffMode(false)} />}
      {flashEl}
    </div>
  );
}

function MemberPanel({ k, program, rewards, bill, setBill, big = false }: { k: ReturnType<typeof useCounter>; program: LoyaltyProgram; rewards: Reward[]; bill: string; setBill: (v: string) => void; big?: boolean }) {
  if (k.res?.kind !== "member") return null;
  const m = k.res.member, t = tierOf(program, m.lifetime_points), b = Number(bill) || 0;
  const ti = program.tiers.findIndex((x) => x.name === t.name);
  return (
    <div className={big ? "ly-sm-res ok" : "ly-result ok"} style={big ? { placeItems: "stretch", textAlign: "left" } : undefined}>
      <div className="hd" style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <span className="wf-av lg">{(m.name ?? "M").slice(0, 2).toUpperCase()}</span>
        <div>
          <h3 style={{ margin: 0 }}>{m.name || `+${m.mobile}`}</h3>
          <p style={{ margin: "2px 0 0" }}>
            <TierBadge name={t.name} index={ti} /> · <b className="ly-pts">{m.points} points</b> · {m.visits} visits
          </p>
        </div>
      </div>
      {k.done && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span className="badge badge-success">{k.done.text}</span>
          <UndoButton done={k.done} onUndo={k.undo} busy={k.busy} />
        </div>
      )}
      {stampsOn(program) && (
        <div style={{ display: "grid", gap: 8 }}>
          <StampCard have={m.stamps} need={program.stamps_need} reward={program.stamps_reward} who={m.name?.split(" ")[0]} fresh={k.fresh} celebrate={k.fresh !== undefined} />
          {m.stamps >= program.stamps_need ? (
            <button type="button" className="btn btn-primary" disabled={k.busy} onClick={() => k.memberStep(() => giveStampReward(m.id, k.outletId, k.staffName), big)}>
              <Icon name="loyalty" size={14} /> Give {program.stamps_reward}
            </button>
          ) : (
            <button type="button" className="btn btn-secondary" disabled={k.busy} onClick={() => k.memberStep(() => addStamp(m.id, k.outletId, k.staffName), big)}>
              <Icon name="plus" size={14} /> Add a stamp only
            </button>
          )}
        </div>
      )}
      <div className="field" style={{ marginBottom: 0 }}>
        <label htmlFor="ct_pb">Add a purchase: bill (AED)</label>
        <div className="ly-codein">
          <input id="ct_pb" type="number" min={1} value={bill} onChange={(e) => setBill(e.target.value)} placeholder="e.g. 85" style={{ fontFamily: "inherit", letterSpacing: 0, textTransform: "none" }} />
          <button type="button" className="btn btn-primary" disabled={k.busy || !b} onClick={() => k.memberStep(() => addPurchase(m.id, b, k.outletId, k.staffName), big)}>
            <Icon name="plus" size={14} /> Add
          </button>
        </div>
        <div className="hint">{b ? `They get ${pointsFor(program, m.lifetime_points, b)} points${stampsOn(program) && (program.stamp_rule === "visit" || b >= program.stamp_min_bill) && m.stamps < program.stamps_need ? " and a stamp" : ""}.` : `Points speed for ${t.name}: ${t.mult}×`}</div>
      </div>
      {rewards.length > 0 && (
        <div className="field" style={{ marginBottom: 0 }}>
          <label>Or use points for a reward</label>
          <div className="wf-list">
            {rewards.map((r) => (
              <div className="wf-row" key={r.id}>
                <span className="wf-row-main">
                  <b>{r.name}</b>
                  <small>{r.points} points</small>
                </span>
                <button type="button" className={`btn btn-sm ${m.points >= r.points ? "btn-primary" : "btn-secondary"}`} disabled={k.busy || m.points < r.points} onClick={() => k.memberStep(() => giveReward(m.id, r.id, k.outletId, k.staffName), big)}>
                  {m.points >= r.points ? "Give" : `${r.points - m.points} more`}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      <button type="button" className="btn btn-secondary" onClick={() => (k.setRes(null), k.setDone(null), setBill(""))}>
        Done
      </button>
    </div>
  );
}

function StaffList({ staff, onMsg }: { staff: { id: string; name: string; active: boolean }[]; onMsg: (m: string, bad?: boolean) => void }) {
  const router = useRouter();
  const [confirm, confirmEl] = useConfirm();
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [busy, start] = useTransition();
  return (
    <div className="card wf-card">
      <div className="wf-card-h">
        <div>
          <h3>Counter staff</h3>
          <p>Each person signs in to staff mode with their own 4-number PIN, so you can see who redeemed what</p>
        </div>
      </div>
      <div className="wf-list">
        {staff.length === 0 && <div className="wf-empty">No staff yet. Add the people who work at the counter.</div>}
        {staff.map((s) => (
          <div className="wf-row" key={s.id}>
            <span className="wf-av">{s.name.slice(0, 2).toUpperCase()}</span>
            <span className="wf-row-main">
              <b>{s.name}</b>
              <small>PIN set · kept secret</small>
            </span>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Remove ${s.name}`}
              onClick={async () => {
                if (await confirm({ title: `Remove ${s.name}?`, message: "Their PIN stops working. What they redeemed stays in the history.", confirmLabel: "Remove", tone: "danger", icon: "trash" }))
                  start(async () => {
                    const r = await deleteStaff(s.id);
                    onMsg(r.ok ? r.message ?? "Removed" : r.error, !r.ok);
                    if (r.ok) router.refresh();
                  });
              }}
            >
              <Icon name="trash" size={14} />
            </button>
          </div>
        ))}
      </div>
      <form
        className="wf-two"
        style={{ alignItems: "end" }}
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await saveStaff(name, pin);
            onMsg(r.ok ? r.message ?? "Added" : r.error, !r.ok);
            if (r.ok) {
              setName("");
              setPin("");
              router.refresh();
            }
          });
        }}
      >
        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="st_n">Name</label>
          <input id="st_n" type="text" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="e.g. Aisha" />
        </div>
        <div className="field" style={{ marginBottom: 0, display: "flex", gap: 8, alignItems: "end" }}>
          <div style={{ flex: 1 }}>
            <label htmlFor="st_p">4-number PIN</label>
            <input id="st_p" type="password" inputMode="numeric" autoComplete="new-password" value={pin} maxLength={4} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} placeholder="••••" />
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <Icon name="plus" size={14} /> Add
          </button>
        </div>
      </form>
      {confirmEl}
    </div>
  );
}

function StaffMode({ program, rewards, stores, initialOutlet, onExit }: { program: LoyaltyProgram; rewards: Reward[]; stores: { id: string; name: string }[]; initialOutlet: string; onExit: () => void }) {
  const [flash, flashEl] = useFlash();
  const [who, setWho] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [shake, setShake] = useState(false);
  const [outlet, setOutlet] = useState(initialOutlet);
  const [code, setCode] = useState("");
  const [bill, setBill] = useState("");
  const [count, setCount] = useState(0);
  const [checking, startPin] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const k = useCounter(program, outlet || null, who, (m) => (setCount((n) => n + 1), flash(m)), (e) => flash(e, "bad"));
  const storeName = stores.find((s) => s.id === outlet)?.name ?? "Counter";

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  const press = (key: string) => {
    if (checking) return;
    const next = key === "⌫" ? pin.slice(0, -1) : pin.length < 4 ? pin + key : pin;
    setPin(next);
    if (next.length === 4)
      startPin(async () => {
        const r = await verifyPin(next);
        setPin("");
        if (r.ok) {
          beep(true);
          setWho(r.name);
          setTimeout(() => inputRef.current?.focus(), 50);
        } else {
          beep(false);
          setShake(true);
          setTimeout(() => setShake(false), 400);
        }
      });
  };

  if (!who) {
    return (
      <div className="ly-sm" role="dialog" aria-label="Staff mode">
        <div className="ly-sm-h">
          <span className="wf-tile">
            <Icon name="qr" size={16} />
          </span>
          <div>
            <b>Staff mode</b>
            <small>For the counter tablet</small>
          </div>
          <button type="button" className="btn btn-secondary" onClick={onExit}>
            Exit
          </button>
        </div>
        <div className="ly-sm-pin">
          <h2>Enter your PIN</h2>
          <div className={`ly-dots${shake ? " shake" : ""}`}>
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={i < pin.length ? "on" : ""} />
            ))}
          </div>
          <div className="ly-keypad">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((x, i) =>
              x ? (
                <button type="button" key={i} onClick={() => press(x)} aria-label={x === "⌫" ? "Delete" : x}>
                  {x}
                </button>
              ) : (
                <span key={i} />
              ),
            )}
          </div>
          {stores.length > 1 && (
            <div style={{ width: 260, textAlign: "left" }}>
              <CustomSelect value={outlet} onChange={setOutlet} options={stores.map((s) => ({ value: s.id, label: s.name }))} ariaLabel="Store" icon="building" />
            </div>
          )}
        </div>
        {flashEl}
      </div>
    );
  }

  const r = k.res;
  return (
    <div className="ly-sm" role="dialog" aria-label="Staff mode">
      <div className="ly-sm-h">
        <span className="wf-tile">
          <Icon name="qr" size={16} />
        </span>
        <div>
          <b>{storeName}</b>
          <small>
            Signed in: {who} · {count} done
          </small>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => (setWho(null), k.setRes(null), k.setDone(null))}>
          Lock
        </button>
        <button type="button" className="btn btn-secondary" onClick={onExit}>
          Exit
        </button>
      </div>
      <div className="ly-sm-body">
        <form
          className="ly-sm-in"
          onSubmit={(e) => {
            e.preventDefault();
            setBill("");
            k.check(code, true);
          }}
        >
          <div className="ly-scan" style={{ height: 200 }}>
            <span>Type or paste the code</span>
          </div>
          <input ref={inputRef} value={code} onChange={(e) => setCode(e.target.value)} placeholder="CODE OR MOBILE" autoComplete="off" aria-label="Code or mobile" />
          <button type="submit" className="btn btn-primary" style={{ height: 64, fontSize: 18 }} disabled={k.busy || !code.trim()}>
            Check
          </button>
        </form>
        <div>
          {!r && !k.done && (
            <div className="ly-sm-res">
              <span className="ic" style={{ background: "rgba(217,168,86,.12)", color: "var(--gold-ink)" }}>
                <Icon name="qr" size={54} />
              </span>
              <h2>Ready</h2>
              <p>Type the guest&apos;s code or mobile on the left.</p>
            </div>
          )}
          {!r && k.done && (
            <div className="ly-sm-res ok">
              <span className="ic">
                <Icon name="check" size={58} />
              </span>
              <h2>Done</h2>
              <p>{k.done.text}</p>
              <UndoButton done={k.done} onUndo={k.undo} busy={k.busy} />
              <button type="button" className="btn btn-primary" onClick={() => (k.setDone(null), setCode(""), inputRef.current?.focus())}>
                Next guest
              </button>
            </div>
          )}
          {r?.kind === "bad" && (
            <div className="ly-sm-res bad">
              <span className="ic">
                <Icon name="close" size={58} />
              </span>
              <h2>{r.title}</h2>
              <p>{r.why}</p>
              <button type="button" className="btn btn-secondary" onClick={() => (k.setRes(null), setCode(""), inputRef.current?.focus())}>
                Try another
              </button>
            </div>
          )}
          {r?.kind === "coupon" &&
            (() => {
              const b = Number(bill) || 0, off = discountOf(r.coupon, b), short = needsBill(r.coupon) && b < r.coupon.min_spend;
              return (
                <div className="ly-sm-res ok">
                  <span className="ic">
                    <Icon name="check" size={58} />
                  </span>
                  <h2>Good to use</h2>
                  <p>
                    {r.coupon.name}
                    {r.member ? ` · ${r.member.name || ""}` : ""}
                  </p>
                  {needsBill(r.coupon) ? (
                    <>
                      <input type="number" min={0} value={bill} onChange={(e) => setBill(e.target.value)} placeholder="Bill AED" aria-label="Bill in AED" inputMode="decimal" />
                      <div className="pay">{b ? `Pays ${aed(Math.max(0, b - off))}` : couponDesc(r.coupon)}</div>
                      {short && b > 0 && <p style={{ color: "#e2685c" }}>Bill must be at least AED {r.coupon.min_spend}</p>}
                    </>
                  ) : (
                    <div className="pay">Give: {r.coupon.product || "free item"}</div>
                  )}
                  <button type="button" className="btn btn-primary" disabled={k.busy || short || (needsBill(r.coupon) && !b)} onClick={() => k.redeem(b, true)}>
                    <Icon name="check" size={16} /> Redeem
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => k.setRes(null)}>
                    Cancel
                  </button>
                </div>
              );
            })()}
          {r?.kind === "new" && (
            <div className="ly-sm-res">
              <h2>Not a member yet</h2>
              <p>+{r.mobile} can join now{program.signup_bonus ? ` and get ${program.signup_bonus} points` : ""}.</p>
              <button type="button" className="btn btn-primary" disabled={k.busy} onClick={() => k.join(r.mobile, "")}>
                <Icon name="plus" size={16} /> Add as member
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => k.setRes(null)}>
                Cancel
              </button>
            </div>
          )}
          {r?.kind === "member" && <MemberPanel k={k} program={program} rewards={rewards} bill={bill} setBill={setBill} big />}
        </div>
      </div>
      {flashEl}
    </div>
  );
}
