"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons/Icon";
import type { AdminActionState } from "@/components/admin/ActionForm";
import type { FeatureItem, FeatureModule } from "@brandgills/shared";

export type MatrixMode = "free" | "credits" | "off";
export type MatrixValue = { mode: MatrixMode; credits: number };

const MODE_LABEL: Record<MatrixMode, string> = { free: "Free", credits: "Credits", off: "Off" };

function kindLabel(item: FeatureItem, rulePer: Record<string, string>): string {
  if (item.kind === "page") return "Screen";
  if (item.kind === "action") return "Action";
  if (item.kind === "rule") return `Lock point · per ${item.rule ? rulePer[item.rule] : "item"}`;
  return "Core";
}

function unitLabel(item: FeatureItem, rulePer: Record<string, string>): string {
  if (item.kind === "page") return "one-time unlock";
  if (item.kind === "action") return "per use";
  return `per ${item.rule ? rulePer[item.rule] : "item"}`;
}

// Admin → Access Control: every function of one portal, grouped by module,
// each with Free / Credits / Off and a credit price. Hidden inputs carry
// every value, so collapsed modules still submit.
export function FeatureMatrix({
  action,
  modules,
  initial,
  stats,
  rulePer,
  ruleExtrasHref,
}: {
  action: (prev: AdminActionState, formData: FormData) => Promise<AdminActionState>;
  modules: FeatureModule[];
  initial: Record<string, MatrixValue>;
  stats: Record<string, { count: number; credits: number }>;
  /** rule key → what one unlock covers (campaign, creator…). */
  rulePer: Record<string, string>;
  /** rule key → its own page with rule-specific options, when it has any. */
  ruleExtrasHref: Record<string, string>;
}) {
  const [state, formAction, pending] = useActionState<AdminActionState, FormData>(action, undefined);
  const [values, setValues] = useState<Record<string, MatrixValue>>(initial);
  const [open, setOpen] = useState<Set<string>>(() => new Set(modules.map((m) => m.id)));
  const [query, setQuery] = useState("");

  const dirtyKeys = useMemo(
    () => Object.keys(values).filter((k) => values[k].mode !== initial[k]?.mode || (values[k].mode === "credits" && values[k].credits !== initial[k]?.credits)),
    [values, initial],
  );

  const q = query.trim().toLowerCase();
  const matches = (i: FeatureItem) => !q || i.title.toLowerCase().includes(q) || i.description.toLowerCase().includes(q);

  function set(key: string, patch: Partial<MatrixValue>) {
    setValues((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  }
  function toggle(id: string) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <form action={formAction} className="fm">
      {Object.entries(values).map(([key, v]) => (
        <span key={key} hidden>
          <input type="hidden" name={`mode:${key}`} value={v.mode} />
          <input type="hidden" name={`credits:${key}`} value={v.credits} />
        </span>
      ))}

      <div className="fm-toolbar">
        <div className="fm-search">
          <Icon name="search" size={14} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search functions…" aria-label="Search functions" />
        </div>
        <div className="fm-legend">
          <span className="fm-dot free" /> Free
          <span className="fm-dot credits" /> Credits
          <span className="fm-dot off" /> Off
        </div>
        <div className="fm-toolbar-btns">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(new Set(modules.map((m) => m.id)))}>
            Expand all
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(new Set())}>
            Collapse all
          </button>
        </div>
      </div>

      {modules.map((m) => {
        const items = m.items.filter(matches);
        if (items.length === 0) return null;
        const isOpen = q ? true : open.has(m.id);
        const configurable = m.items.filter((i) => i.kind !== "core");
        const count = (mode: MatrixMode) => configurable.filter((i) => values[i.key]?.mode === mode).length;
        return (
          <section className={`fm-module${isOpen ? " open" : ""}`} key={m.id}>
            <button type="button" className="fm-module-head" onClick={() => toggle(m.id)} aria-expanded={isOpen}>
              <Icon name="chevronDown" size={14} className="fm-chevron" />
              <span className="fm-module-icon">
                <Icon name={m.icon as IconName} size={16} />
              </span>
              <span className="fm-module-title">
                <b>{m.title}</b>
                <span>
                  {m.items.length} function{m.items.length === 1 ? "" : "s"}
                </span>
              </span>
              <span className="fm-module-counts">
                {count("free") > 0 && <span className="fm-count free">{count("free")} free</span>}
                {count("credits") > 0 && <span className="fm-count credits">{count("credits")} credits</span>}
                {count("off") > 0 && <span className="fm-count off">{count("off")} off</span>}
                {configurable.length < m.items.length && <span className="fm-count core">{m.items.length - configurable.length} always on</span>}
              </span>
            </button>

            {isOpen && (
              <div className="fm-rows">
                {items.map((item) => {
                  const v = values[item.key];
                  const stat = stats[item.key];
                  const modes: MatrixMode[] = item.kind === "rule" ? ["free", "credits"] : ["free", "credits", "off"];
                  const changed = dirtyKeys.includes(item.key);
                  return (
                    <div className={`fm-row mode-${item.kind === "core" ? "core" : v?.mode}${changed ? " changed" : ""}`} key={item.key}>
                      <div className="fm-row-main">
                        <div className="fm-row-title">
                          {item.title}
                          <span className="fm-kind">{kindLabel(item, rulePer)}</span>
                          {changed && <span className="fm-changed">Unsaved</span>}
                        </div>
                        <div className="fm-row-desc">{item.description}</div>
                        {stat && stat.count > 0 && (
                          <div className="fm-row-stat">
                            <Icon name="lock" size={11} /> {stat.count} unlock{stat.count === 1 ? "" : "s"}
                            {stat.credits > 0 ? ` · ${stat.credits} credits earned` : ""}
                          </div>
                        )}
                      </div>

                      <div className="fm-row-ctrl">
                        {item.kind === "core" || !v ? (
                          <span className="fm-always">
                            <Icon name="checkCircle" size={13} /> Always on
                          </span>
                        ) : (
                          <>
                            <div className="fm-seg" role="radiogroup" aria-label={`${item.title} access`}>
                              {modes.map((mode) => (
                                <button
                                  type="button"
                                  key={mode}
                                  role="radio"
                                  aria-checked={v.mode === mode}
                                  className={`fm-seg-btn ${mode}${v.mode === mode ? " active" : ""}`}
                                  onClick={() => set(item.key, { mode })}
                                >
                                  {mode === "credits" && <Icon name="lock" size={11} />}
                                  {MODE_LABEL[mode]}
                                </button>
                              ))}
                            </div>
                            <div className={`fm-credit${v.mode === "credits" ? "" : " disabled"}`}>
                              <input
                                type="number"
                                min={0}
                                max={10000}
                                step={1}
                                value={v.credits}
                                disabled={v.mode !== "credits"}
                                onChange={(e) => set(item.key, { credits: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                                aria-label={`${item.title} credits`}
                              />
                              <span>
                                cr <small>{unitLabel(item, rulePer)}</small>
                              </span>
                            </div>
                            {item.rule && ruleExtrasHref[item.rule] && (
                              <Link href={ruleExtrasHref[item.rule]} className="fm-more" title="More options for this lock point">
                                <Icon name="settings" size={14} />
                              </Link>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}

      <div className={`fm-savebar${dirtyKeys.length ? " dirty" : ""}`}>
        <div className="fm-savebar-msg">
          {state?.error ? (
            <span className="admin-form-msg error">{state.error}</span>
          ) : dirtyKeys.length ? (
            <>
              <b>{dirtyKeys.length}</b> unsaved change{dirtyKeys.length === 1 ? "" : "s"}
            </>
          ) : state?.success ? (
            <span className="admin-form-msg success">{state.success}</span>
          ) : (
            "All changes saved · live for everyone as soon as you save"
          )}
        </div>
        <button type="button" className="btn btn-secondary" disabled={!dirtyKeys.length || pending} onClick={() => setValues(initial)}>
          Reset
        </button>
        <button type="submit" className="btn btn-gold" disabled={!dirtyKeys.length || pending}>
          {pending ? "Saving…" : "Save changes"}
        </button>
      </div>
    </form>
  );
}
