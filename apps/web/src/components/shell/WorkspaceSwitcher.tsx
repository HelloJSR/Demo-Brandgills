"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { initialsOf } from "@/lib/format";
import { WORKSPACE_ROLE_META, type WorkspaceRole } from "@brandgills/shared";

export interface SwitcherOption {
  id: string;
  name: string;
  logoUrl: string | null;
  role: WorkspaceRole;
  own: boolean;
  client: boolean;
}

function Logo({ o, size = 30 }: { o: SwitcherOption; size?: number }) {
  return (
    <span className="ws-logo" style={{ width: size, height: size, ...(o.logoUrl ? { backgroundImage: `url('${o.logoUrl}')` } : {}) }}>
      {!o.logoUrl && initialsOf(o.name)}
    </span>
  );
}

/** Brand sidebar: which brand workspace you're in, and switching between them. */
export function WorkspaceSwitcher({ currentId, options, canAddClient, collapsed }: { currentId: string; options: SwitcherOption[]; canAddClient: boolean; collapsed?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.id === currentId) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  if (!current) return null;
  const canSwitch = options.length > 1 || canAddClient;

  return (
    <div className={`ws-switch${open ? " open" : ""}`} ref={ref}>
      <button type="button" className="ws-current" onClick={() => canSwitch && setOpen((v) => !v)} aria-expanded={open} title={collapsed ? current.name : undefined}> 
        <Logo o={current} />
        {!collapsed && (
          <>
            <span className="ws-text">
              <b>{current.name}</b>
              <small>{current.own ? "Your workspace" : `${WORKSPACE_ROLE_META[current.role].label}${current.client ? " · client brand" : ""}`}</small>
            </span>
            {canSwitch && <Icon name="chevronDown" size={13} />}
          </>
        )}
      </button>
      {open && (
        <div className="ws-menu" role="menu">
          <div className="ws-menu-label">Workspaces</div>
          {options.map((o) => (
            <a
              role="menuitem"
              key={o.id}
              className={`ws-item${o.id === current.id ? " active" : ""}`}
              href={o.id === current.id ? undefined : `/api/workspace/switch?to=${encodeURIComponent(o.id)}`}
              aria-current={o.id === current.id ? "true" : undefined}
            >
              <Logo o={o} size={26} />
              <span className="ws-text">
                <b>{o.name}</b>
                <small>{o.own ? "Your workspace" : `${WORKSPACE_ROLE_META[o.role].label}${o.client ? " · client" : ""}`}</small>
              </span>
              {o.id === current.id && <Icon name="check" size={13} />}
            </a>
          ))}
          {canAddClient && (
            <Link href="/brand/clients" className="ws-add" onClick={() => setOpen(false)}>
              <Icon name="plus" size={13} /> Add client brand
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
