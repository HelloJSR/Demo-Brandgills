"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import type { PlanTrial } from "@/lib/plan-trial";

// Admin → Membership Plans → plan form → Trial. Field names are read by
// saveMembershipPlan (actions.ts); features and limits during the trial are set
// on the plan's "Trial access" tab.
export function TrialFields({ trial, priceAdmin, currency, planId }: { trial: PlanTrial; priceAdmin: number; currency: string; planId?: string }) {
  const [on, setOn] = useState(trial.enabled);
  const [mode, setMode] = useState(trial.mode);
  const [type, setType] = useState(trial.type);
  const [card, setCard] = useState(trial.card);
  const [convert, setConvert] = useState(trial.autoConvert);
  const today = new Date().toISOString().slice(0, 10);
  const off = trial.off.length;
  const caps = Object.keys(trial.limits).length;
  return (
    <div className="ptf">
      <label className="adm-toggle-row">
        <input type="checkbox" name="trial_enabled" checked={on} onChange={(e) => setOn(e.target.checked)} />
        <div>
          <b>Offer a trial</b>
          <span>Members can try this plan before paying. One trial per account, on any plan.</span>
        </div>
      </label>

      {on && (
        <>
          <div className="field">
            <span className="ptf-lbl">How long</span>
            <div className="ptf-seg" role="group" aria-label="How long">
              <button type="button" className={mode === "days" ? "active" : ""} aria-pressed={mode === "days"} onClick={() => setMode("days")}>
                Number of days
              </button>
              <button type="button" className={mode === "date" ? "active" : ""} aria-pressed={mode === "date"} onClick={() => setMode("date")}>
                Until a date
              </button>
            </div>
            <input type="hidden" name="trial_mode" value={mode} />
          </div>
          <div className="adm-fields-2">
            {mode === "days" ? (
              <div className="field">
                <label htmlFor="trial_days">Trial length (days)</label>
                <input id="trial_days" name="trial_days" type="number" min="1" max="365" step="1" defaultValue={trial.days} required />
                <span className="hint">Counted from the moment the member starts it.</span>
              </div>
            ) : (
              <div className="field">
                <label htmlFor="trial_end_date">Trial ends on</label>
                <input id="trial_end_date" name="trial_end_date" type="date" min={today} defaultValue={trial.endDate ?? ""} required />
                <span className="hint">Everyone&apos;s trial ends at the end of this day. After it, no new trials start.</span>
              </div>
            )}
            <div className="field">
              <span className="ptf-lbl">Trial type</span>
              <div className="ptf-seg" role="group" aria-label="Trial type">
                <button type="button" className={type === "free" ? "active" : ""} aria-pressed={type === "free"} onClick={() => setType("free")}>
                  Free
                </button>
                <button type="button" className={type === "paid" ? "active" : ""} aria-pressed={type === "paid"} onClick={() => setType("paid")}>
                  Paid
                </button>
              </div>
              <input type="hidden" name="trial_type" value={type} />
            </div>
          </div>
          {type === "paid" && (
            <div className="field" style={{ maxWidth: 260 }}>
              <label htmlFor="trial_price">Trial price ({currency})</label>
              <input id="trial_price" name="trial_price" type="number" min="0.01" step="0.01" defaultValue={trial.priceInr > 0 ? priceAdmin : ""} required />
              <span className="hint">Paid by card when the trial starts. Not taken off the plan price later.</span>
            </div>
          )}
          <label className="adm-toggle-row">
            <input
              type="checkbox"
              name="trial_card"
              checked={card || type === "paid"}
              disabled={type === "paid"}
              onChange={(e) => {
                setCard(e.target.checked);
                if (!e.target.checked) setConvert(false);
              }}
            />
            <div>
              <b>Ask for card details</b>
              <span>{type === "paid" ? "A paid trial always saves the card it was paid with." : "The member saves a card through Stripe when starting the trial (nothing is charged then)."}</span>
            </div>
          </label>
          {type === "paid" && <input type="hidden" name="trial_card" value="on" />}
          <label className="adm-toggle-row">
            <input type="checkbox" name="trial_auto_convert" checked={convert && (card || type === "paid")} disabled={!(card || type === "paid")} onChange={(e) => setConvert(e.target.checked)} />
            <div>
              <b>Auto-convert when the trial ends</b>
              <span>The full plan price is charged to the saved card and the plan continues. Members are told 2 days ahead and can turn it off.</span>
            </div>
          </label>
          <div className="ptf-rules">
            <div>
              <Icon name="checkCircle" size={14} /> <span><b>One trial per account.</b> Always on: a member who has had any trial can&apos;t start another.</span>
            </div>
            <div>
              <Icon name="clock" size={14} /> <span><b>Trial expiry.</b> Access ends automatically when the trial ends{convert ? ", unless the card is charged" : ""}.</span>
            </div>
            <div>
              <Icon name="lock" size={14} />{" "}
              <span>
                <b>Features during the trial.</b> {off || caps ? `${off} switched off, ${caps} limit${caps === 1 ? "" : "s"} set.` : "Same as the plan."}{" "}
                {planId ? <Link href={`/admin/memberships/${planId}/trial`}>Set trial access</Link> : "Save the plan, then set them on its Trial access tab."}
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
