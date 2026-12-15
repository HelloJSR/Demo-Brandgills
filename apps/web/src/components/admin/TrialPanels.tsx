"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { ActionForm, type AdminActionState } from "@/components/admin/ActionForm";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

// Interactive parts of Admin → Trial Version: change history, copy from a
// plan, the personal nudge, and the automations builder.

function Drawer({ open, onClose, title, sub, children, foot }: { open: boolean; onClose: () => void; title: ReactNode; sub?: string; children: ReactNode; foot?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="tv-scrim" onClick={onClose} />
      <aside className="tv-drawer" role="dialog" aria-modal="true">
        <div className="tv-dr-head">
          <div>
            <h3>{title}</h3>
            {sub && <p>{sub}</p>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="tv-dr-body">{children}</div>
        {foot && <div className="tv-dr-foot">{foot}</div>}
      </aside>
    </>
  );
}

export interface HistoryEntry {
  id: string;
  who: string;
  when: string;
  what: string;
  restore?: () => Promise<void>;
}

/** Every published change to this portal's trial, with Restore. */
export function TrialHistory({ entries, label }: { entries: HistoryEntry[]; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-secondary btn-sm tv-hbtn" onClick={() => setOpen(true)}>
        <Icon name="clock" size={14} /> History
      </button>
      <Drawer open={open} onClose={() => setOpen(false)} title="Change history" sub={`Every change to the ${label.toLowerCase()} trial — who made it and when.`}>
        {entries.length === 0 ? (
          <p className="tv-muted">No changes yet.</p>
        ) : (
          <div className="tv-hist">
            {entries.map((e, i) => (
              <div key={e.id} className={`tv-hi${i === 0 ? " now" : ""}`}>
                <em />
                <div>
                  <b>{e.what}</b>
                  <span>
                    {e.who} · {e.when}
                  </span>
                  {e.restore && (
                    <form action={e.restore}>
                      <button className="btn btn-secondary btn-sm">Restore the settings before this</button>
                    </form>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Drawer>
    </>
  );
}

/** Start the trial's access list from a membership plan. */
export function TrialCopyPlan({ action, plans }: { action: (prev: AdminActionState, fd: FormData) => Promise<AdminActionState>; plans: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="tv-pop-wrap">
      <button type="button" className="btn btn-secondary btn-sm tv-hbtn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Icon name="copy" size={14} /> Copy from a plan
      </button>
      {open && (
        <div className="tv-pop">
          <b>Copy a plan&apos;s access into this trial</b>
          <span>The trial then gives the same functions, prices and limits. You can fine-tune it after.</span>
          {plans.length === 0 ? (
            <p className="tv-muted">No membership plans for this portal yet.</p>
          ) : (
            <ActionForm action={action} submitLabel="Copy" pendingLabel="Copying…" confirmMessage="Replace the trial's current access with this plan's?">
              <select name="plan" required defaultValue="">
                <option value="" disabled>
                  Choose a plan
                </option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </ActionForm>
          )}
        </div>
      )}
    </div>
  );
}

/** A personal follow-up for one person on a trial, written from what they did. */
export function TrialNudge({
  name,
  signals,
  text,
  action,
}: {
  name: string;
  signals: { label: string; value: string }[];
  text: string;
  action: (prev: AdminActionState, fd: FormData) => Promise<AdminActionState>;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<AdminActionState, FormData>(action, undefined);
  return (
    <>
      <button type="button" className="btn btn-secondary btn-sm tv-nudge-btn" onClick={() => setOpen(true)}>
        <Icon name="send" size={13} /> Nudge
      </button>
      <Drawer open={open} onClose={() => setOpen(false)} title={`Nudge ${name}`} sub="Written from what they did in their trial. Edit it, then send — by e-mail and in-app.">
        {signals.map((s) => (
          <div key={s.label} className="tv-signal">
            <span>{s.label}</span>
            <b>{s.value}</b>
          </div>
        ))}
        <form action={formAction} className="tv-nudge-form">
          <label htmlFor="nudge-text">Message</label>
          <textarea id="nudge-text" name="text" rows={9} defaultValue={text} maxLength={3000} />
          <FieldSuggest kind="trial_nudge" />
          {state?.error && <div className="admin-form-msg error">{state.error}</div>}
          {state?.success && <div className="admin-form-msg success">{state.success}</div>}
          <div className="tv-dr-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>
              Close
            </button>
            <button className="btn btn-gold btn-sm" disabled={pending}>
              {pending ? "Sending…" : "Send now"}
            </button>
          </div>
        </form>
      </Drawer>
    </>
  );
}

export interface AutomationValues {
  rescue: { on: boolean; day: number; below: number };
  hot: { on: boolean; above: number };
  limit: { on: boolean };
  winback: { on: boolean; days: number; coupon: string };
}
type Step = { kind: "trigger" | "cond" | "action" | "wait"; icon: IconName; small: string; title: string; note?: string };

/** The four ready-made automations: switch each on, set its numbers, see how it runs. */
export function TrialAutomations({
  action,
  initial,
  stats,
  label,
}: {
  action: (prev: AdminActionState, fd: FormData) => Promise<AdminActionState>;
  initial: AutomationValues;
  stats: Record<keyof AutomationValues, number>;
  label: string;
}) {
  const [v, setV] = useState(initial);
  const [sel, setSel] = useState<keyof AutomationValues>("rescue");
  const [state, formAction, pending] = useActionState<AdminActionState, FormData>(action, undefined);
  const who = label.toLowerCase();

  const LIB: { id: keyof AutomationValues; name: string; desc: string }[] = [
    { id: "rescue", name: "Rescue quiet trials", desc: `Day ${v.rescue.day}, barely used → tips + offer` },
    { id: "hot", name: "Hot lead to the team", desc: `Score ${v.hot.above}+ → tell the admins` },
    { id: "limit", name: "Limit reached", desc: "Hit a trial limit → upgrade e-mail" },
    { id: "winback", name: "Win back", desc: `Ended ${v.winback.days} days ago → comeback offer` },
  ];
  const flows: Record<keyof AutomationValues, Step[]> = {
    rescue: [
      { kind: "trigger", icon: "clock", small: "When", title: `Trial reaches day ${v.rescue.day}`, note: `${label} trials` },
      { kind: "cond", icon: "filter", small: "If", title: `Likely-to-buy score under ${v.rescue.below}`, note: "Hardly used the main features" },
      { kind: "action", icon: "mail", small: "Then", title: "Send a tips e-mail", note: "Written from what they did" },
    ],
    hot: [
      { kind: "trigger", icon: "trendUp", small: "When", title: `Score goes above ${v.hot.above}`, note: `${label} trials` },
      { kind: "action", icon: "bell", small: "Then", title: "Tell the admins", note: "In-app + e-mail, with their reason" },
      { kind: "action", icon: "users", small: "So", title: "Someone follows up", note: "Call or nudge before it ends" },
    ],
    limit: [
      { kind: "trigger", icon: "lock", small: "When", title: "Someone uses up a trial limit", note: "Campaigns, unlocks or applications" },
      { kind: "action", icon: "mail", small: "Then", title: "Send the upgrade e-mail", note: "Links to the plans" },
    ],
    winback: [
      { kind: "trigger", icon: "clock", small: "When", title: `Trial ended ${v.winback.days} days ago`, note: "And they didn't buy" },
      { kind: "action", icon: "mail", small: "Then", title: "Send a comeback offer", note: v.winback.coupon ? `With code ${v.winback.coupon}` : "Add a coupon code below (optional)" },
    ],
  };

  return (
    <form action={formAction} className="tv-auto">
      {v.rescue.on && <input type="hidden" name="rescue" value="on" />}
      {v.hot.on && <input type="hidden" name="hot" value="on" />}
      {v.limit.on && <input type="hidden" name="limit" value="on" />}
      {v.winback.on && <input type="hidden" name="winback" value="on" />}
      <input type="hidden" name="rescue_day" value={v.rescue.day} />
      <input type="hidden" name="rescue_below" value={v.rescue.below} />
      <input type="hidden" name="hot_above" value={v.hot.above} />
      <input type="hidden" name="winback_days" value={v.winback.days} />
      <input type="hidden" name="winback_coupon" value={v.winback.coupon} />

      <div className="tv-auto-grid">
        <div className="tv-card tv-lib">
          <h4>Ready-made automations</h4>
          {LIB.map((l) => (
            <div key={l.id} className={`tv-lib-item${sel === l.id ? " on" : ""}`}>
              <button type="button" className="tv-lib-main" onClick={() => setSel(l.id)}>
                <b>{l.name}</b>
                <span>{l.desc}</span>
                <small>{stats[l.id] ? `Ran ${stats[l.id]} time${stats[l.id] === 1 ? "" : "s"}` : "Not run yet"}</small>
              </button>
              <button
                type="button"
                className={`tv-switch${v[l.id].on ? " on" : ""}`}
                onClick={() => setV((p) => ({ ...p, [l.id]: { ...p[l.id], on: !p[l.id].on } }))}
                aria-pressed={v[l.id].on}
                aria-label={`${l.name} on or off`}
              />
            </div>
          ))}
          <p className="tv-muted">They run once every morning. Nobody gets the same message twice.</p>
        </div>

        <div className="tv-canvas">
          <div className="tv-flow-head">
            <b>{LIB.find((l) => l.id === sel)?.name}</b>
            <span className={`tv-live${v[sel].on ? " on" : ""}`}>{v[sel].on ? "On" : "Off"}</span>
          </div>
          {flows[sel].map((s, i) => (
            <div key={i} className="tv-flow-step">
              {i > 0 && <div className="tv-conn" />}
              <div className={`tv-node ${s.kind}`}>
                <span className="tv-ni">
                  <Icon name={s.icon} size={15} />
                </span>
                <div>
                  <small>{s.small}</small>
                  <b>{s.title}</b>
                </div>
                {s.note && <span className="tv-node-note">{s.note}</span>}
              </div>
            </div>
          ))}

          <div className="tv-flow-settings">
            {sel === "rescue" && (
              <>
                <label>
                  On day
                  <input type="number" min={1} max={90} value={v.rescue.day} onChange={(e) => setV((p) => ({ ...p, rescue: { ...p.rescue, day: Math.max(1, Math.min(90, Math.round(Number(e.target.value) || 1))) } }))} />
                </label>
                <label>
                  If the score is under
                  <input type="number" min={1} max={100} value={v.rescue.below} onChange={(e) => setV((p) => ({ ...p, rescue: { ...p.rescue, below: Math.max(1, Math.min(100, Math.round(Number(e.target.value) || 1))) } }))} />
                </label>
              </>
            )}
            {sel === "hot" && (
              <label>
                When the score is above
                <input type="number" min={1} max={100} value={v.hot.above} onChange={(e) => setV((p) => ({ ...p, hot: { ...p.hot, above: Math.max(1, Math.min(100, Math.round(Number(e.target.value) || 1))) } }))} />
              </label>
            )}
            {sel === "limit" && <p className="tv-muted">Uses the limits you set in “What they can use” (Setup tab).</p>}
            {sel === "winback" && (
              <>
                <label>
                  Days after the trial ended
                  <input type="number" min={1} max={90} value={v.winback.days} onChange={(e) => setV((p) => ({ ...p, winback: { ...p.winback, days: Math.max(1, Math.min(90, Math.round(Number(e.target.value) || 1))) } }))} />
                </label>
                <label>
                  Coupon code (optional)
                  <input type="text" maxLength={32} placeholder="e.g. COMEBACK20" value={v.winback.coupon} onChange={(e) => setV((p) => ({ ...p, winback: { ...p.winback, coupon: e.target.value.toUpperCase() } }))} />
                </label>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="pa-save">
        <div className="pa-save-msg">
          {state?.error ? <span className="admin-form-msg error">{state.error}</span> : state?.success ? <span className="admin-form-msg success">{state.success}</span> : `Automations for ${who} trials · ${Object.values(v).filter((a) => a.on).length} of 4 on`}
        </div>
        <button className="btn btn-gold" disabled={pending}>
          {pending ? "Saving…" : "Save automations"}
        </button>
      </div>
    </form>
  );
}
