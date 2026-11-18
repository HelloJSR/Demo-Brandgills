"use client";

import { useActionState, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { uiZoom } from "@/lib/ui-zoom";
import { menuPosition, type MenuPosition } from "@/lib/menu-position";
import type { AdminActionState } from "@/components/admin/ActionForm";

export interface AddFunctionOption {
  key: string;
  title: string;
  description: string;
  module: string;
  /** "screen" (unlocked once) or "per use". */
  type: string;
}

interface Choice {
  value: string;
  label: string;
  hint?: string;
  tag?: string;
}

// Themed dropdown (the browser's native <select> clips long labels and ignores
// the admin theme). The menu is position: fixed so tables never clip it.
function Dropdown({
  label,
  icon,
  placeholder,
  choices,
  value,
  onChange,
  disabled,
}: {
  label: string;
  icon: IconName;
  placeholder: string;
  choices: Choice[];
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<MenuPosition & { width: number }>({ top: 0, left: 0, maxHeight: 420, width: 0 });
  const btn = useRef<HTMLButtonElement>(null);
  const current = choices.find((c) => c.value === value);
  return (
    <div className="fx-field">
      <span className="fx-field-label">{label}</span>
      <button
        ref={btn}
        type="button"
        className={`fx-add-pick${current ? " has-value" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        disabled={disabled}
        onClick={() => {
          // The whole list fits on screen (opens upward when there's more room above).
          const r = btn.current?.getBoundingClientRect();
          const z = uiZoom();
          if (r && btn.current) setPos({ ...menuPosition(btn.current, { width: Math.max(r.width / z, 300) }), width: r.width / z });
          setOpen((o) => !o);
        }}
      >
        <Icon name={icon} size={15} />
        <span className={current ? "fx-add-val" : "fx-add-ph"}>{current ? current.label : placeholder}</span>
        <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <>
          <div className="pa-shield" onClick={() => setOpen(false)} />
          <div className="pa-menu fx-add-menu" role="listbox" style={{ top: pos.top, bottom: pos.bottom, left: pos.left, width: Math.max(pos.width, 300), maxHeight: pos.maxHeight, overflowY: "auto" }}>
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
                <b>
                  {c.label}
                  {c.tag && <em>{c.tag}</em>}
                </b>
                {c.hint && <small>{c.hint}</small>}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// Access Control → "Add a function": pick a module, then one of its functions.
export function AddFunctionForm({
  action,
  options,
}: {
  action: (prev: AdminActionState, formData: FormData) => Promise<AdminActionState>;
  options: AddFunctionOption[];
}) {
  const [state, formAction, pending] = useActionState<AdminActionState, FormData>(action, undefined);
  const [mod, setMod] = useState("");
  const [picked, setPicked] = useState("");

  const modules = [...new Set(options.map((o) => o.module))];
  const inModule = options.filter((o) => o.module === mod);
  const current = options.find((o) => o.key === picked);

  return (
    <form
      className="fx-add"
      action={(fd) => {
        formAction(fd);
        setPicked("");
        setMod("");
      }}
    >
      <input type="hidden" name="extra_key" value={picked} />
      <Dropdown
        label="Module"
        icon="grid"
        placeholder="Choose a module…"
        choices={modules.map((m) => ({ value: m, label: m, hint: `${options.filter((o) => o.module === m).length} function${options.filter((o) => o.module === m).length === 1 ? "" : "s"} available` }))}
        value={mod}
        onChange={(v) => {
          setMod(v);
          setPicked("");
        }}
      />
      <Dropdown
        label="Function"
        icon="shield"
        placeholder={mod ? "Choose a function…" : "Choose a module first"}
        choices={inModule.map((o) => ({ value: o.key, label: o.title, hint: o.description, tag: o.type }))}
        value={picked}
        onChange={setPicked}
        disabled={!mod}
      />
      <button type="submit" className="btn btn-gold fx-add-btn" disabled={!current || pending}>
        <Icon name="plus" size={14} /> {pending ? "Adding…" : "Add function"}
      </button>
      {state?.error && <span className="admin-form-msg error">{state.error}</span>}
      {state?.success && <span className="admin-form-msg success">{state.success}</span>}
    </form>
  );
}
