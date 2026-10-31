"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";

// The sales Team Tree: an org chart (like the reference design) or a list. Every member is a
// card with a level tag on top, their photo, name, referral code and numbers; lines run
// from sponsor to team. Expand the tree to a chosen level, or open / close any branch.

export interface TreeNode {
  id: string;
  name: string;
  code: string | null;
  photo: string | null;
  place: string | null;
  sales: number;
  teamEarned: string;
  /** Share of this month's target reached (null = no target set). */
  monthPct: number | null;
  children: TreeNode[];
}

const countAll = (n: TreeNode): number => n.children.reduce((s, c) => s + 1 + countAll(c), 0);
const depthOf = (nodes: TreeNode[]): number => (nodes.length ? 1 + Math.max(...nodes.map((n) => depthOf(n.children))) : 0);
const initials = (name: string) => name.replace(/^@/, "").slice(0, 2).toUpperCase();

function Card({ node, depth, open, onToggle }: { node: TreeNode; depth: number; open: boolean; onToggle: () => void }) {
  const hasKids = node.children.length > 0;
  return (
    <div className="tt-card">
      <div className="tt-tag">Level {depth + 1}</div>
      <div className="tt-body">
        <Link href={`/admin/users/${node.id}`} className="tt-avatar" aria-label={`${node.name}, open profile`}>
          {node.photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={node.photo} alt="" />
          ) : (
            initials(node.name)
          )}
        </Link>
        <div className="tt-text">
          <Link href={`/admin/users/${node.id}`} className="tt-name">
            {node.name}
          </Link>
          <span className="tt-sub">{node.code ?? "no code"}</span>
          <span className="tt-sub">
            {node.sales} sale{node.sales === 1 ? "" : "s"}
            {node.teamEarned ? ` · ${node.teamEarned} team` : ""}
          </span>
          {node.place && <span className="tt-sub tt-place">{node.place}</span>}
        </div>
      </div>
      {node.monthPct !== null && (
        <div className="tt-target" title={`${node.monthPct}% of this month's target`}>
          <span style={{ width: `${node.monthPct}%` }} />
        </div>
      )}
      {hasKids && (
        <button type="button" className="tt-toggle" onClick={onToggle} aria-expanded={open} aria-label={open ? `Hide ${node.name}'s team` : `Show ${node.name}'s team`}>
          {open ? <Icon name="minus" size={11} /> : node.children.length}
        </button>
      )}
    </div>
  );
}

function Branch({ node, depth, collapsed, toggle }: { node: TreeNode; depth: number; collapsed: Set<string>; toggle: (id: string) => void }) {
  const open = !collapsed.has(node.id);
  const kids = node.children;
  // Many members with no team of their own: stack them in two columns instead of one very wide row.
  const stacked = open && kids.length >= 4 && kids.every((k) => k.children.length === 0);
  return (
    <li>
      <Card node={node} depth={depth} open={open} onToggle={() => toggle(node.id)} />
      {open && kids.length > 0 &&
        (stacked ? (
          <div className="tt-stack">
            <div className="tt-stack-grid">
              {kids.map((k) => (
                <Card key={k.id} node={k} depth={depth + 1} open={false} onToggle={() => undefined} />
              ))}
            </div>
          </div>
        ) : (
          <ul>
            {kids.map((k) => (
              <Branch key={k.id} node={k} depth={depth + 1} collapsed={collapsed} toggle={toggle} />
            ))}
          </ul>
        ))}
    </li>
  );
}

function listRows(nodes: TreeNode[], collapsed: Set<string>, depth = 0, out: { node: TreeNode; depth: number }[] = []) {
  for (const n of nodes) {
    out.push({ node: n, depth });
    if (!collapsed.has(n.id)) listRows(n.children, collapsed, depth + 1, out);
  }
  return out;
}

export function TeamTreeChart({ roots }: { roots: TreeNode[] }) {
  const levels = useMemo(() => depthOf(roots), [roots]);
  const [view, setView] = useState<"chart" | "list">("chart");
  const [expandTo, setExpandTo] = useState(0); // 0 = all levels
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  // On a phone the list is the easier view.
  useEffect(() => {
    if (window.matchMedia("(max-width: 700px)").matches) setView("list");
  }, []);

  const applyLevel = (n: number) => {
    setExpandTo(n);
    const next = new Set<string>();
    if (n > 0) {
      const walk = (list: TreeNode[], depth: number) => {
        for (const node of list) {
          if (depth + 1 >= n && node.children.length) next.add(node.id);
          walk(node.children, depth + 1);
        }
      };
      walk(roots, 0);
    }
    setCollapsed(next);
  };
  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const total = roots.reduce((s, r) => s + 1 + countAll(r), 0);

  return (
    <div className="tt">
      <div className="tt-bar">
        <span className="tt-count">
          {total} member{total === 1 ? "" : "s"} · {levels} level{levels === 1 ? "" : "s"}
        </span>
        <div className="tt-controls">
          <label className="tt-expand">
            <span>Expand to</span>
            <select value={expandTo} onChange={(e) => applyLevel(Number(e.target.value))} aria-label="Expand the tree to a level">
              <option value={0}>All levels</option>
              {Array.from({ length: levels }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  Level {n}
                </option>
              ))}
            </select>
          </label>
          <div className="tt-views" role="group" aria-label="View">
            <button type="button" className={view === "chart" ? "active" : ""} onClick={() => setView("chart")} aria-pressed={view === "chart"}>
              <Icon name="sales" size={14} /> Chart
            </button>
            <button type="button" className={view === "list" ? "active" : ""} onClick={() => setView("list")} aria-pressed={view === "list"}>
              <Icon name="list" size={14} /> List
            </button>
          </div>
          <Link href="/admin/sales/new" className="btn btn-gold btn-sm">
            <Icon name="plus" size={14} /> Add member
          </Link>
        </div>
      </div>

      {view === "chart" ? (
        <div className="tt-scroll">
          <div className="tt-forest">
            {roots.map((r) => (
              <div className="tt-tree" key={r.id}>
                <ul>
                  <Branch node={r} depth={0} collapsed={collapsed} toggle={toggle} />
                </ul>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="tt-list">
          <table className="dtable">
            <thead>
              <tr>
                <th>Member</th>
                <th>Level</th>
                <th>Referral code</th>
                <th className="col-right">Team</th>
                <th className="col-right">Sales</th>
                <th className="col-right">Team earnings</th>
                <th className="col-right">Target</th>
              </tr>
            </thead>
            <tbody>
              {listRows(roots, collapsed).map(({ node, depth }) => (
                <tr key={node.id}>
                  <td>
                    <div className="tt-row" style={{ paddingLeft: depth * 20 }}>
                      {node.children.length ? (
                        <button type="button" className="tt-row-toggle" onClick={() => toggle(node.id)} aria-label={collapsed.has(node.id) ? "Show team" : "Hide team"}>
                          <Icon name={collapsed.has(node.id) ? "plus" : "minus"} size={11} />
                        </button>
                      ) : (
                        <span className="tt-row-toggle blank" />
                      )}
                      <Link href={`/admin/users/${node.id}`} className="tt-avatar sm" aria-hidden tabIndex={-1}>
                        {node.photo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={node.photo} alt="" />
                        ) : (
                          initials(node.name)
                        )}
                      </Link>
                      <span className="tt-row-name">
                        <Link href={`/admin/users/${node.id}`}>{node.name}</Link>
                        {node.place && <small>{node.place}</small>}
                      </span>
                    </div>
                  </td>
                  <td>Level {depth + 1}</td>
                  <td>
                    <span className="mono">{node.code ?? "—"}</span>
                  </td>
                  <td className="col-right">{countAll(node)}</td>
                  <td className="col-right">{node.sales}</td>
                  <td className="col-right">{node.teamEarned || "—"}</td>
                  <td className="col-right">{node.monthPct === null ? "—" : `${node.monthPct}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
