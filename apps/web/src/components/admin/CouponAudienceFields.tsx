"use client";

import "@/app/coupon-plan-select.css";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { fmtAdmin } from "@/lib/format";
import { audienceKinds, audienceLabel } from "@/lib/plan-audience";

export interface CouponPlanOption {
  id: string;
  name: string;
  audience: string;
  price_inr: number;
  active: boolean;
}

const EVERYONE = "creator,brand,agency";
const KINDS = ["creator", "brand", "agency"];
const OPTIONS = [
  { value: "creator", label: "Creators" },
  { value: "brand", label: "Brands" },
  { value: "agency", label: "Agencies" },
  { value: EVERYONE, label: "Everyone" },
];
const WORD: Record<string, string> = { creator: "creators", brand: "brands", agency: "agencies" };

// Who the coupon is for, then a dropdown of only the plans those accounts can buy.
export function CouponAudienceFields({ audiences, planIds, plans }: { audiences: string[]; planIds: string[]; plans: CouponPlanOption[] }) {
  const initial = ["creator", "brand", "agency"].filter((a) => audiences.includes(a)).join(",") || EVERYONE;
  const [audience, setAudience] = useState(initial);
  const [ticked, setTicked] = useState<string[]>(planIds);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    // The form runs below the fold, so bring the whole list into view.
    menuRef.current?.scrollIntoView({ block: "nearest" });
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const chosen = audience.split(",");
  const fits = (p: CouponPlanOption, list: string[]) => audienceKinds(p.audience).some((k) => list.includes(k));
  // A coupon can't be used on a plan that is switched off or free, so those only stay listed while this coupon already has them.
  const shown = plans.filter((p) => fits(p, chosen) && ((p.active && Number(p.price_inr) > 0) || ticked.includes(p.id)));
  const selected = shown.filter((p) => ticked.includes(p.id));
  const who = audience === EVERYONE ? "every account" : chosen.map((a) => WORD[a]).join(" and ");
  const whoTitle = audience === EVERYONE ? "Everyone" : chosen.map((a) => OPTIONS.find((o) => o.value === a)?.label).join(" and ");
  /** Ticks or unticks one kind of account; at least one stays ticked. */
  const toggleKind = (kind: string) => {
    const next = KINDS.filter((k) => (k === kind ? !chosen.includes(k) : chosen.includes(k)));
    if (next.length) changeAudience(next.join(","));
  };
  const toggle = (id: string) => setTicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  function changeAudience(next: string) {
    setAudience(next);
    const nextChosen = next.split(",");
    setTicked((list) => list.filter((id) => {
      const plan = plans.find((p) => p.id === id);
      return !!plan && fits(plan, nextChosen);
    }));
  }

  return (
    <>
      <div className="adm-fields-2 cps-fields">
        <div className="field">
          <label id="coupon_audience_label">Coupon is for</label>
          <div className="cps-kinds" role="group" aria-labelledby="coupon_audience_label">
            {OPTIONS.filter((o) => o.value !== EVERYONE).map((o) => (
              <button key={o.value} type="button" role="checkbox" aria-checked={chosen.includes(o.value)} className={`cps-kind${chosen.includes(o.value) ? " on" : ""}`} onClick={() => toggleKind(o.value)}>
                <span className="cps-box"><Icon name="check" size={12} /></span>
                {o.label}
              </button>
            ))}
            <button type="button" className={`cps-kind cps-kind-all${audience === EVERYONE ? " on" : ""}`} aria-pressed={audience === EVERYONE} onClick={() => changeAudience(EVERYONE)}>
              Everyone
            </button>
          </div>
          <input type="hidden" name="coupon_audience" value={audience} />
          <div className="hint">Tick one or more.</div>
        </div>
        <div className="field" ref={rootRef}>
          <label htmlFor="coupon_plans">Plans</label>
          <div className="cps-anchor">
            <button ref={triggerRef} type="button" id="coupon_plans" className="cps-trigger" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              <span>{selected.length === 0 ? "All plans" : selected.length === 1 ? selected[0].name : `${selected.length} plans selected`}</span>
              <Icon name="chevronDown" size={15} />
            </button>
            {open && (
              <div ref={menuRef} className="cps-menu" role="group" aria-label="Plans">
                <button type="button" className="cps-opt" role="checkbox" aria-checked={selected.length === 0} onClick={() => setTicked([])}>
                  <span className="cps-box"><Icon name="check" size={12} /></span>
                  <span className="cps-nm">
                    <b>All plans</b>
                    <small>Works on every plan for {who}</small>
                  </span>
                </button>
                <div className="cps-sep" />
                {shown.length === 0 && <p className="cps-empty">No active plans for {who} yet.</p>}
                {shown.map((p) => (
                  <button type="button" key={p.id} className="cps-opt" role="checkbox" aria-checked={ticked.includes(p.id)} onClick={() => toggle(p.id)}>
                    <span className="cps-box"><Icon name="check" size={12} /></span>
                    <span className="cps-nm">
                      <b>{p.name}</b>
                      <small>{p.audience === "all" ? "All accounts" : `${audienceLabel(p.audience)} plan`}</small>
                    </span>
                    <span className="cps-price">{fmtAdmin(Number(p.price_inr))}</span>
                  </button>
                ))}
                <div className="cps-done">
                  <button type="button" className="btn btn-gold btn-sm" onClick={() => { setOpen(false); triggerRef.current?.focus(); }}>Done</button>
                </div>
              </div>
            )}
          </div>
          {selected.length > 0 && (
            <div className="cps-chips">
              {selected.map((p) => (
                <span className="cps-chip" key={p.id}>
                  {p.name}
                  <button type="button" aria-label={`Remove ${p.name}`} onClick={() => toggle(p.id)}><Icon name="close" size={11} /></button>
                </span>
              ))}
            </div>
          )}
          <div className="hint">{shown.length === 1 ? `Only one plan is available for ${who} right now.` : "Pick one or more, or leave it on All plans."}</div>
          {selected.map((p) => (
            <input type="hidden" name="plan_ids" value={p.id} key={p.id} />
          ))}
        </div>
      </div>
      <p className="cps-summary">
        <Icon name="info" size={14} />
        <span><b>{whoTitle}</b> can use this coupon on <b>{selected.length ? selected.map((p) => p.name).join(", ") : "all their plans"}</b>.</span>
      </p>
    </>
  );
}
