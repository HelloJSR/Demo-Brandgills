"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons/Icon";
import type { AdminActionState } from "@/components/admin/ActionForm";
import type { FeatureItem, FeatureModule } from "@brandgills/shared";

export type MatrixMode = "free" | "credits" | "off";
export type MatrixValue = { mode: MatrixMode; credits: number };

const MODE_LABEL: Record<MatrixMode, string> = { free: "Free", credits: "Credits", off: "Off" };

const KIND_META: Record<FeatureItem["kind"], { label: string; icon: IconName }> = {
  page: { label: "Screen", icon: "grid" },
  action: { label: "Action", icon: "send" },
  rule: { label: "Lock point", icon: "lock" },
  core: { label: "Core", icon: "shield" },
};

/** Plain-language effect of the current setting, as users will experience it. */
function effectText(item: FeatureItem, v: MatrixValue | undefined, rulePer: Record<string, string>): string {
  if (item.kind === "core" || !v) return "Always available";
  const per = item.rule ? rulePer[item.rule] : "item";
  if (v.mode === "off") return item.kind === "page" ? "Hidden from the sidebar & blocked" : "Blocked for everyone";
  if (v.mode === "free" || v.credits === 0) return item.kind === "rule" ? `Open — no unlock needed` : "Open to everyone";
  if (item.kind === "page") return `Unlock once for ${v.credits} cr, then open`;
  if (item.kind === "action") return `${v.credits} cr charged every time`;
  return `${v.credits} cr to unlock each ${per}`;
}

// Admin → Access Control: every function of one portal, grouped by module,
// each with Free / Credits / Off and a credit price, laid out as an aligned
// table. Modules start collapsed; hidden inputs carry every value so
// collapsed modules still submit.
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
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [query, setQuery] = useState("");

  const dirtyKeys = useMemo(
    () => Object.keys(values).filter((k) => values[k].mode !== initial[k]?.mode || (values[k].mode === "credits" && values[k].credits !== initial[k]?.credits)),
    [values, initial],
  );

  const q = query.trim().toLowerCase();
  const matches = (i: FeatureItem) => !q || i.title.toLowerCase().includes(q) || i.description.toLowerCase().includes(q);
  const allOpen = modules.every((m) => open.has(m.id));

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
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a function, e.g. “offer” or “calendar”" aria-label="Search functions" />
          {query && (
            <button type="button" className="fm-search-clear" onClick={() => setQuery("")} aria-label="Clear search">
              <Icon name="close" size={12} />
            </button>
          )}
        </div>
        <div className="fm-legend">
          <span>
            <i className="fm-dot free" /> Free — open to all
          </span>
          <span>
            <i className="fm-dot credits" /> Credits — pay to use
          </span>
          <span>
            <i className="fm-dot off" /> Off — hidden & blocked
          </span>
        </div>
        <button type="button" className="btn btn-secondary btn-sm fm-expand" onClick={() => setOpen(allOpen ? new Set() : new Set(modules.map((m) => m.id)))}>
          <Icon name={allOpen ? "chevronDown" : "chevronRight"} size={13} /> {allOpen ? "Collapse all" : "Expand all"}
        </button>
      </div>

      <div className="fm-list">
        {modules.map((m) => {
          const items = m.items.filter(matches);
          if (items.length === 0) return null;
          const isOpen = q ? true : open.has(m.id);
          const configurable = m.items.filter((i) => i.kind !== "core");
          const count = (mode: MatrixMode) => configurable.filter((i) => values[i.key]?.mode === mode).length;
          const moduleDirty = m.items.filter((i) => dirtyKeys.includes(i.key)).length;
          return (
            <section className={`fm-module${isOpen ? " open" : ""}`} key={m.id}>
              <button type="button" className="fm-module-head" onClick={() => toggle(m.id)} aria-expanded={isOpen}>
                <Icon name="chevronRight" size={14} className="fm-chevron" />
                <span className="fm-module-icon">
                  <Icon name={m.icon as IconName} size={16} />
                </span>
                <span className="fm-module-title">
                  <b>{m.title}</b>
                  <span>{m.items.map((i) => i.title).join(" · ")}</span>
                </span>
                <span className="fm-module-counts">
                  {moduleDirty > 0 && <span className="fm-count dirty">{moduleDirty} unsaved</span>}
                  <span className={`fm-count free${count("free") ? "" : " zero"}`}>{count("free")} free</span>
                  <span className={`fm-count credits${count("credits") ? "" : " zero"}`}>{count("credits")} credits</span>
                  <span className={`fm-count off${count("off") ? "" : " zero"}`}>{count("off")} off</span>
                  <span className="fm-count core">{m.items.length - configurable.length} always on</span>
                </span>
              </button>

              {isOpen && (
                <div className="fm-table" role="table" aria-label={`${m.title} functions`}>
                  <div className="fm-tr fm-th" role="row">
                    <span role="columnheader">Function</span>
                    <span role="columnheader">Type</span>
                    <span role="columnheader">Access</span>
                    <span role="columnheader">Credits</span>
                    <span role="columnheader">What users get</span>
                    <span role="columnheader">Usage</span>
                  </div>
                  {items.map((item) => {
                    const v = values[item.key];
                    const stat = stats[item.key];
                    const modes: MatrixMode[] = item.kind === "rule" ? ["free", "credits"] : ["free", "credits", "off"];
                    const changed = dirtyKeys.includes(item.key);
                    const mode = item.kind === "core" || !v ? "core" : v.mode;
                    return (
                      <div className={`fm-tr mode-${mode}${changed ? " changed" : ""}`} role="row" key={item.key}>
                        <div className="fm-td fm-fn" role="cell">
                          <b>
                            {item.title}
                            {changed && <span className="fm-changed">Unsaved</span>}
                          </b>
                          <span>{item.description}</span>
                        </div>
                        <div className="fm-td" role="cell">
                          <span className={`fm-kind kind-${item.kind}`}>
                            <Icon name={KIND_META[item.kind].icon} size={11} />
                            {KIND_META[item.kind].label}
                          </span>
                        </div>
                        <div className="fm-td" role="cell">
                          {mode === "core" ? (
                            <span className="fm-always">
                              <Icon name="checkCircle" size={13} /> Always on
                            </span>
                          ) : (
                            <div className="fm-seg" role="radiogroup" aria-label={`${item.title} access`}>
                              {modes.map((md) => (
                                <button
                                  type="button"
                                  key={md}
                                  role="radio"
                                  aria-checked={v.mode === md}
                                  className={`fm-seg-btn ${md}${v.mode === md ? " active" : ""}`}
                                  onClick={() => set(item.key, { mode: md })}
                                >
                                  {MODE_LABEL[md]}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="fm-td" role="cell">
                          {mode === "core" ? (
                            <span className="fm-na">—</span>
                          ) : (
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
                              <span>cr</span>
                            </div>
                          )}
                        </div>
                        <div className="fm-td fm-effect" role="cell">
                          <span className={`fm-effect-dot ${mode}`} />
                          {effectText(item, v, rulePer)}
                          {item.rule && ruleExtrasHref[item.rule] && (
                            <Link href={ruleExtrasHref[item.rule]} className="fm-more-link">
                              More options
                            </Link>
                          )}
                        </div>
                        <div className="fm-td fm-usage" role="cell">
                          {stat && stat.count > 0 ? (
                            <>
                              <b>{stat.count.toLocaleString("en-IN")}</b> unlock{stat.count === 1 ? "" : "s"}
                              {stat.credits > 0 && <small>{stat.credits.toLocaleString("en-IN")} cr earned</small>}
                            </>
                          ) : (
                            <span className="fm-na">—</span>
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
      </div>

      <div className={`fm-savebar${dirtyKeys.length ? " dirty" : ""}`}>
        <div className="fm-savebar-msg">
          {state?.error ? (
            <span className="admin-form-msg error">{state.error}</span>
          ) : dirtyKeys.length ? (
            <>
              <b>{dirtyKeys.length}</b> unsaved change{dirtyKeys.length === 1 ? "" : "s"} — not live until you save
            </>
          ) : state?.success ? (
            <span className="admin-form-msg success">{state.success}</span>
          ) : (
            "All changes saved · settings apply to everyone as soon as you save"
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
