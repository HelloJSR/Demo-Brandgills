"use client";

import { useActionState, useMemo, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { uiZoom } from "@/lib/ui-zoom";
import { menuPosition, type MenuPosition } from "@/lib/menu-position";
import type { AdminActionState } from "@/components/admin/ActionForm";
import type { FeatureConfig, FeatureItem, FeatureModule, FeaturePortal } from "@brandgills/shared";

// One editor for BOTH places access is set, so they look and work the same:
//  • Admin → Access Control          (variant "platform": what users with no plan get)
//  • Admin → Membership Plans → plan (variant "plan": what that plan's members get)
//
// Admin → Membership Plans → one plan → "What members get".
// For every screen, action and lock point in a module, pick what this plan's
// members get. Anything left on "Same as everyone" follows Admin → Access
// Control (what users with no plan get).

export type PlanMode = "default" | "free" | "credits" | "off";
export type PlanValue = { mode: PlanMode; credits: number };

type Choice = { value: PlanMode; label: string; hint: string };
const CHOICES: Choice[] = [
  { value: "default", label: "Same as everyone", hint: "Follows the default rules" },
  { value: "free", label: "Free for members", hint: "Included in this plan" },
  { value: "credits", label: "Costs credits", hint: "Members pay a price you set" },
  { value: "off", label: "Not available", hint: "Hidden / blocked for members" },
];

const PLATFORM_CHOICES: Choice[] = [
  { value: "free", label: "Free", hint: "Open to everyone" },
  { value: "credits", label: "Costs credits", hint: "Users pay a price you set" },
  { value: "off", label: "Turned off", hint: "Hidden and blocked for everyone" },
];

const KIND: Record<string, { label: string; icon: IconName; per: string }> = {
  page: { label: "Screen", icon: "grid", per: "to unlock it once" },
  action: { label: "Action", icon: "send", per: "each time they use it" },
  rule: { label: "Unlock", icon: "lock", per: "per unlock" },
  core: { label: "Core", icon: "shield", per: "" },
};

const describe = (f: FeatureConfig | undefined) => (!f || f.mode === "free" || (f.mode === "credits" && f.credits === 0) ? "Free" : f.mode === "off" ? "Not available" : `${f.credits} credits`);

function resultOf(item: FeatureItem, v: PlanValue, base: FeatureConfig | undefined, platform: boolean, per?: string): { text: string; tone: "same" | "free" | "paid" | "off" } {
  if (platform) {
    if (v.mode === "off") return { text: item.kind === "page" ? "Hidden from everyone" : "Blocked for everyone", tone: "off" };
    if (v.mode === "free" || v.credits === 0) return { text: item.kind === "rule" ? "Open — no unlock needed" : "Open to everyone", tone: "free" };
    return { text: `${v.credits} credit${v.credits === 1 ? "" : "s"} ${item.kind === "rule" ? `per ${per ?? "item"}` : KIND[item.kind].per}`, tone: "paid" };
  }
  if (v.mode === "default") return { text: `Same as everyone: ${describe(base)}`, tone: "same" };
  if (v.mode === "free") return { text: "Free for members", tone: "free" };
  if (v.mode === "off") return { text: item.kind === "page" ? "Hidden from members" : "Blocked for members", tone: "off" };
  return { text: `${v.credits} credit${v.credits === 1 ? "" : "s"} ${KIND[item.kind].per}`, tone: "paid" };
}

/** A small themed dropdown (the browser's own <select> ignores the theme). */
function ModeSelect({ value, choices, onChange, label }: { value: PlanMode; choices: Choice[]; onChange: (v: PlanMode) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<MenuPosition & { width: number }>({ top: 0, left: 0, maxHeight: 420, width: 0 });
  const btn = useRef<HTMLButtonElement>(null);
  const current = choices.find((c) => c.value === value) ?? choices[0];
  return (
    <div className="pa-select">
      <button
        ref={btn}
        type="button"
        className={`pa-select-btn tone-${value}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onClick={() => {
          // The whole list fits on screen (opens upward when there's more room above).
          const r = btn.current?.getBoundingClientRect();
          const z = uiZoom();
          const width = r ? Math.max(r.width / z, 230) : 230;
          if (btn.current) setPos({ ...menuPosition(btn.current, { width }), width });
          setOpen((o) => !o);
        }}
      >
        <span>{current.label}</span>
        <Icon name="chevronDown" size={13} />
      </button>
      {open && (
        <>
          <div className="pa-shield" onClick={() => setOpen(false)} />
          <div className="pa-menu" role="listbox" style={{ top: pos.top, bottom: pos.bottom, left: pos.left, minWidth: pos.width, maxHeight: pos.maxHeight, overflowY: "auto" }}>
            {choices.map((c) => (
              <button
                type="button"
                role="option"
                aria-selected={c.value === value}
                key={c.value}
                className={c.value === value ? "is-current" : ""}
                onClick={() => {
                  onChange(c.value);
                  setOpen(false);
                }}
              >
                <b>{c.label}</b>
                <small>{c.hint}</small>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function PlanAccessEditor({
  action,
  portals,
  defaults,
  initial,
  variant = "plan",
  limitable = {},
  limitsInitial = {},
  stats = {},
  rulePer = {},
  ruleExtrasHref = {},
  compareTo,
  accent,
}: {
  variant?: "plan" | "platform";
  /** platform, Agency Portal: the Brand Portal's settings, shown beside each row so the differences stand out. */
  compareTo?: Record<string, PlanValue>;
  /** Colour of the portal being edited ("creator" | "brand" | "agency"). */
  accent?: string;
  /** plan: functions that can be capped per membership period → what is counted ("campaigns"). */
  limitable?: Record<string, string>;
  /** plan: the saved caps. */
  limitsInitial?: Record<string, number>;
  /** platform: unlock counts per feature. */
  stats?: Record<string, { count: number; credits: number }>;
  /** platform: what one unlock covers, per lock point. */
  rulePer?: Record<string, string>;
  /** platform: lock points that have their own page with extra options. */
  ruleExtrasHref?: Record<string, string>;
  action: (prev: AdminActionState, formData: FormData) => Promise<AdminActionState>;
  portals: { id: FeaturePortal; label: string; modules: FeatureModule[] }[];
  /** What users with no plan get, per feature / lock point. */
  defaults: Record<string, FeatureConfig>;
  initial: Record<string, PlanValue>;
}) {
  const [state, formAction, pending] = useActionState<AdminActionState, FormData>(action, undefined);
  const [values, setValues] = useState<Record<string, PlanValue>>(initial);
  const [saved, setSaved] = useState<Record<string, PlanValue>>(initial);
  const [open, setOpen] = useState<Set<string>>(() => new Set([`${portals[0]?.id}:${portals[0]?.modules[0]?.id}`]));
  const [query, setQuery] = useState("");
  const [limits, setLimits] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(limitsInitial).map(([k, n]) => [k, String(n)])));
  const [savedLimits, setSavedLimits] = useState<Record<string, string>>(limits);

  const dirty = useMemo(
    () => [
      ...Object.keys(values).filter((k) => values[k].mode !== saved[k]?.mode || (values[k].mode === "credits" && values[k].credits !== saved[k]?.credits)),
      ...Object.keys({ ...limits, ...savedLimits }).filter((k) => (limits[k] ?? "") !== (savedLimits[k] ?? "")).map((k) => `limit:${k}`),
    ],
    [values, saved, limits, savedLimits],
  );
  const isPlatform = variant === "platform";
  const customised = Object.values(values).filter((v) => (isPlatform ? v.mode !== "free" : v.mode !== "default")).length;
  const q = query.trim().toLowerCase();

  const get = (key: string): PlanValue => values[key] ?? { mode: "default", credits: 0 };
  const set = (key: string, patch: Partial<PlanValue>) => setValues((p) => ({ ...p, [key]: { ...(p[key] ?? { mode: "default", credits: 0 }), ...patch } }));
  const setMany = (keys: string[], patch: Partial<PlanValue>) =>
    setValues((p) => {
      const next = { ...p };
      for (const k of keys) next[k] = { ...(next[k] ?? { mode: "default", credits: 0 }), ...patch };
      return next;
    });
  const toggle = (id: string) =>
    setOpen((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const everyModuleId = portals.flatMap((p) => p.modules.map((m) => `${p.id}:${m.id}`));
  const allOpen = everyModuleId.every((id) => open.has(id));

  /** Which options a row offers: lock points can't be switched off. */
  const baseChoices = isPlatform ? PLATFORM_CHOICES : CHOICES;
  const choicesFor = (item: FeatureItem) => (item.kind === "rule" ? baseChoices.filter((c) => c.value !== "off") : baseChoices);
  // A plan can't change "contact details in chat" (it covers both sides of a chat); the platform-wide page can.
  const editable = (item: FeatureItem) => item.kind === "page" || item.kind === "action" || (item.kind === "rule" && (isPlatform || item.rule !== "chat_contact"));
  const resetMode: PlanMode = isPlatform ? "free" : "default";

  const sameAsBrand = (key: string) => {
    const b = compareTo?.[key];
    const v = values[key];
    return !b || !v || (v.mode === b.mode && (v.mode !== "credits" || v.credits === b.credits));
  };
  const brandText = (key: string) => {
    const b = compareTo?.[key];
    return !b || b.mode === "free" || (b.mode === "credits" && b.credits === 0) ? "Free" : b.mode === "off" ? "Off" : `${b.credits} credits`;
  };
  const differing = compareTo ? Object.keys(values).filter((k) => !sameAsBrand(k)) : [];

  return (
    <form
      action={(fd) => {
        setSaved(values);
        setSavedLimits(limits);
        return formAction(fd);
      }}
      className={`pa${accent ? ` pa-ac-${accent}` : ""}`}
    >
      {Object.entries(values).map(([key, v]) => (
        <span key={key} hidden>
          <input type="hidden" name={`mode:${key}`} value={v.mode} />
          <input type="hidden" name={`credits:${key}`} value={v.credits} />
        </span>
      ))}

      {Object.entries(limits).map(([key, n]) => (
        <input key={`limit-${key}`} type="hidden" name={`limit:${key}`} value={n} />
      ))}

      <div className="pa-bar">
        <div className="pa-search">
          <Icon name="search" size={14} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a function, e.g. invite, AI, discovery" aria-label="Search functions" />
        </div>
        <span className="pa-summary">
          {isPlatform ? (
            <>
              <b>{customised}</b> function{customised === 1 ? " is" : "s are"} not free
            </>
          ) : (
            <>
              <b>{customised}</b> of this plan&apos;s settings differ from the default
            </>
          )}
        </span>
        {compareTo && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={differing.length === 0}
            title="Set every function to what the Brand Portal has. Press Save access to keep it."
            onClick={() => setValues((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, compareTo[k] ?? v])))}
          >
            Reset to Brand
          </button>
        )}
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(allOpen ? new Set() : new Set(everyModuleId))}>
          <Icon name={allOpen ? "chevronDown" : "chevronRight"} size={13} /> {allOpen ? "Collapse all" : "Expand all"}
        </button>
      </div>

      {portals.map((portal) => (
        <div key={portal.id}>
          {portals.length > 1 && <h3 className="pa-portal-title">{portal.label}</h3>}
          <div className="pa-modules">
            {portal.modules.map((m) => {
              const all = m.items.filter((i) => (!q || i.title.toLowerCase().includes(q) || i.description.toLowerCase().includes(q)));
              if (all.length === 0) return null;
              const id = `${portal.id}:${m.id}`;
              const isOpen = q ? true : open.has(id);
              const editableKeys = m.items.filter(editable).map((i) => i.key);
              const custom = editableKeys.filter((k) => get(k).mode !== resetMode && !(isPlatform && get(k).mode === "credits" && get(k).credits === 0 && false)).length;
              return (
                <section className={`pa-module${isOpen ? " open" : ""}`} key={id}>
                  <button type="button" className="pa-module-head" onClick={() => toggle(id)} aria-expanded={isOpen}>
                    <Icon name="chevronRight" size={14} className="pa-chevron" />
                    <span className="pa-module-icon">
                      <Icon name={m.icon as IconName} size={16} />
                    </span>
                    <span className="pa-module-title">
                      <b>{m.title}</b>
                      <span>{m.items.length} function{m.items.length === 1 ? "" : "s"}</span>
                    </span>
                    <span className={`pa-chip${custom ? " on" : ""}`}>{custom ? (isPlatform ? `${custom} not free` : `${custom} changed for this plan`) : isPlatform ? "all free" : "same as everyone"}</span>
                  </button>

                  {isOpen && (
                    <div className="pa-rows">
                      {all.map((item) => {
                        const isEditable = editable(item);
                        const v = get(item.key);
                        const res = resultOf(item, v, defaults[item.key], isPlatform, rulePer[item.rule ?? ""]);
                        const changed = dirty.includes(item.key);
                        return (
                          <div className={`pa-row${v.mode !== resetMode ? " custom" : ""}${changed ? " changed" : ""}${compareTo && !sameAsBrand(item.key) ? " vs-diff" : ""}`} key={item.key}>
                            <div className="pa-fn">
                              <b>
                                {compareTo && !sameAsBrand(item.key) && <i className="pa-vs-dot" title="Differs from the Brand Portal" />}
                                {item.title}
                                {changed && <span className="pa-unsaved">Unsaved</span>}
                              </b>
                              <span>{item.description}</span>
                              <em className="pa-kind">
                                <Icon name={KIND[item.kind].icon} size={10} /> {KIND[item.kind].label}
                                {isPlatform && stats[item.key]?.count > 0 && <> · {stats[item.key].count.toLocaleString("en-IN")} unlock{stats[item.key].count === 1 ? "" : "s"}{stats[item.key].credits > 0 ? ` · ${stats[item.key].credits.toLocaleString("en-IN")} credits earned` : ""}</>}
                                {isPlatform && item.rule && ruleExtrasHref[item.rule] && (
                                  <>
                                    {" · "}
                                    <a className="link" href={ruleExtrasHref[item.rule]}>
                                      More options
                                    </a>
                                  </>
                                )}
                              </em>
                            </div>

                            {!isEditable ? (
                              <div className="pa-fixed">
                                <Icon name={item.kind === "core" ? "checkCircle" : "info"} size={14} />
                                {item.kind === "core" ? "Always included for everyone" : "Decided per chat for both sides — set it in Access Control"}
                              </div>
                            ) : (
                              <>
                                <div className="pa-choice">
                                  <ModeSelect
                                    value={v.mode}
                                    choices={choicesFor(item)}
                                    label={isPlatform ? `${item.title}: access for everyone` : `${item.title}: what members of this plan get`}
                                    onChange={(mode) => set(item.key, { mode, credits: mode === "credits" && !v.credits ? Math.max(1, defaults[item.key]?.credits ?? 1) : v.credits })}
                                  />
                                  {v.mode === "credits" && (
                                    <label className="pa-credits">
                                      <input
                                        type="number"
                                        min={1}
                                        max={10000}
                                        step={1}
                                        value={v.credits}
                                        onChange={(e) => set(item.key, { credits: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                                        aria-label={`${item.title} credits`}
                                      />
                                      <span>credits</span>
                                    </label>
                                  )}
                                </div>
                                {!isPlatform && limitable[item.key] && v.mode !== "off" && (
                                  <label className="pa-limit">
                                    <span>Up to</span>
                                    <input
                                      type="number"
                                      min={1}
                                      max={1000000}
                                      step={1}
                                      placeholder="Unlimited"
                                      value={limits[item.key] ?? ""}
                                      onChange={(e) => setLimits((p) => ({ ...p, [item.key]: e.target.value.replace(/[^\d]/g, "").slice(0, 7) }))}
                                      aria-label={`${item.title}: how many ${limitable[item.key]} this plan allows`}
                                    />
                                    <span>{limitable[item.key]} per membership period</span>
                                  </label>
                                )}
                                <div className={`pa-result tone-${res.tone}`}>
                                  {res.text}
                                  {compareTo && <span className={`pa-vs${sameAsBrand(item.key) ? "" : " diff"}`}>{sameAsBrand(item.key) ? "Same as Brand" : `Brand: ${brandText(item.key)}`}</span>}
                                  {!isPlatform && limitable[item.key] && limits[item.key] ? ` · up to ${Number(limits[item.key]).toLocaleString("en-IN")} ${limitable[item.key]}` : ""}
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
                      {editableKeys.length > 0 && (
                        <div className="pa-bulk">
                          <span>Set the whole module:</span>
                          <button type="button" onClick={() => setMany(editableKeys, { mode: "free", credits: 0 })}>
                            Everything free
                          </button>
                          <button type="button" onClick={() => setMany(editableKeys.filter((k) => !k.startsWith("rule.")), { mode: "off", credits: 0 })}>
                            Switch everything off
                          </button>
                          {!isPlatform && (
                            <button type="button" onClick={() => setMany(editableKeys, { mode: "default", credits: 0 })}>
                              Back to “same as everyone”
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      ))}

      <div className={`pa-save${dirty.length ? " dirty" : ""}`}>
        <div className="pa-save-msg">
          {state?.error ? (
            <span className="admin-form-msg error">{state.error}</span>
          ) : dirty.length ? (
            <>
              <b>{dirty.length}</b> unsaved change{dirty.length === 1 ? "" : "s"} — not live until you save
            </>
          ) : state?.success ? (
            <span className="admin-form-msg success">{state.success}</span>
          ) : (
            isPlatform ? "All changes saved · applies to everyone with no plan straight away" : "All changes saved · members of this plan get them straight away"
          )}
        </div>
        <button type="button" className="btn btn-secondary" disabled={!dirty.length || pending} onClick={() => {
            setValues(saved);
            setLimits(savedLimits);
          }}>
          Undo
        </button>
        <button type="submit" className="btn btn-gold" disabled={!dirty.length || pending}>
          {pending ? "Saving…" : "Save access"}
        </button>
      </div>
    </form>
  );
}
