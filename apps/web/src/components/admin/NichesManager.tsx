"use client";

import { useState, useTransition, type KeyboardEvent } from "react";
import type { NicheItem } from "@brandgills/shared";
import { Icon } from "@/components/icons/Icon";
import { addNiche, deleteNiche, renameNiche, setNicheHidden, type NicheResult } from "@/app/admin/niches/actions";

type Filter = "all" | "showing" | "hidden";
type Usage = Record<string, { campaigns: number; creators: number }>;

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "showing", label: "Showing" },
  { key: "hidden", label: "Hidden" },
];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const az = (a: NicheItem, b: NicheItem) => a.name.localeCompare(b.name);

function usageText(used?: { campaigns: number; creators: number }): string {
  const parts = [used?.campaigns ? plural(used.campaigns, "campaign") : "", used?.creators ? plural(used.creators, "creator") : ""].filter(Boolean);
  return parts.length ? `Used by ${parts.join(" and ")}` : "Not used yet";
}

export function NichesManager({ initialItems, usage }: { initialItems: NicheItem[]; usage: Usage }) {
  const [items, setItems] = useState(initialItems);
  const [counts, setCounts] = useState(usage);
  const [added, setAdded] = useState<string[]>([]);
  const [newName, setNewName] = useState("");
  const [addMsg, setAddMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [rowError, setRowError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const usedOf = (name: string) => counts[name.toLowerCase()];
  const inUse = (name: string) => {
    const u = usedOf(name);
    return !!u && u.campaigns + u.creators > 0;
  };
  const closeRow = () => {
    setEditing(null);
    setConfirming(null);
    setRowError(null);
  };

  /** Runs one save; the server's list replaces ours, so the page always shows what was stored. */
  const run = (action: () => Promise<NicheResult>, onDone: () => void, onError: (message: string) => void) =>
    startTransition(async () => {
      try {
        const result = await action();
        if ("error" in result) return onError(result.error);
        setItems(result.items);
        onDone();
      } catch {
        onError("Couldn't save. Check your connection and try again.");
      }
    });

  const add = () => {
    const name = newName.replace(/\s+/g, " ").trim();
    if (!name) return setAddMsg({ text: "Type a niche name first.", ok: false });
    run(
      () => addNiche(name),
      () => {
        setNewName("");
        setAdded((a) => [...a, name]);
        setAddMsg({ text: `"${name}" added. It now shows everywhere.`, ok: true });
      },
      (text) => setAddMsg({ text, ok: false }),
    );
  };

  const saveEdit = (oldName: string) => {
    const name = editName.replace(/\s+/g, " ").trim();
    run(
      () => renameNiche(oldName, name),
      () => {
        setCounts((c) => {
          const next = { ...c };
          const moved = next[oldName.toLowerCase()];
          if (moved && oldName.toLowerCase() !== name.toLowerCase()) {
            next[name.toLowerCase()] = moved;
            delete next[oldName.toLowerCase()];
          }
          return next;
        });
        setAdded((a) => a.map((x) => (x === oldName ? name : x)));
        closeRow();
      },
      setRowError,
    );
  };

  const onEditKey = (e: KeyboardEvent<HTMLInputElement>, name: string) => {
    if (e.key === "Enter") {
      e.preventDefault();
      saveEdit(name);
    }
    if (e.key === "Escape") closeRow();
  };

  const q = search.trim().toLowerCase();
  const list = items
    .filter((n) => (filter === "all" ? true : filter === "showing" ? !n.hidden : n.hidden))
    .filter((n) => !q || n.name.toLowerCase().includes(q))
    .sort(az);
  const showing = items.filter((n) => !n.hidden).sort(az);

  return (
    <div className="nch-layout">
      <div className="nch-main">
        <div className="card nch-add">
          <label htmlFor="nch-new">Add a niche</label>
          <div className="nch-add-row">
            <input
              id="nch-new"
              value={newName}
              maxLength={60}
              placeholder="e.g. Halal Food"
              autoComplete="off"
              onChange={(e) => {
                setNewName(e.target.value);
                setAddMsg(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  add();
                }
              }}
            />
            <button type="button" className="btn btn-gold" onClick={add} disabled={pending}>
              <Icon name="plus" size={14} /> Add niche
            </button>
          </div>
          {addMsg && (
            <div className={`nch-msg ${addMsg.ok ? "ok" : "err"}`} role="status">
              {addMsg.text}
            </div>
          )}
        </div>

        <div className="card nch-list-card">
          <div className="nch-tools">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search niches" aria-label="Search niches" autoComplete="off" />
            <div className="nch-seg" role="group" aria-label="Show">
              {FILTERS.map((f) => (
                <button type="button" key={f.key} className={filter === f.key ? "on" : ""} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="nch-list">
            {list.length === 0 && <div className="nch-empty">{q ? "No niche matches this search." : "Nothing hidden right now."}</div>}
            {list.map((n) => {
              const used = usedOf(n.name);
              if (editing === n.name) {
                return (
                  <div className="nch-row" key={n.name}>
                    <div className="nch-edit">
                      <input value={editName} maxLength={60} aria-label="Niche name" autoFocus onChange={(e) => setEditName(e.target.value)} onKeyDown={(e) => onEditKey(e, n.name)} />
                      <button type="button" className="btn btn-gold btn-sm" onClick={() => saveEdit(n.name)} disabled={pending}>
                        Save
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={closeRow}>
                        Cancel
                      </button>
                      <small className={rowError ? "err" : ""}>{rowError ?? (inUse(n.name) ? `${usageText(used)}. They will show the new name too.` : "Nothing uses this niche yet.")}</small>
                    </div>
                  </div>
                );
              }
              if (confirming === n.name) {
                return (
                  <div className="nch-row" key={n.name}>
                    <div className="nch-name">
                      <b>Delete &quot;{n.name}&quot;?</b>
                      <small className={rowError ? "err" : ""}>{rowError ?? "This can't be undone."}</small>
                    </div>
                    <div className="nch-acts">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={closeRow}>
                        Keep
                      </button>
                      <button
                        type="button"
                        className="nch-link danger"
                        disabled={pending}
                        onClick={() =>
                          run(
                            () => deleteNiche(n.name),
                            closeRow,
                            setRowError,
                          )
                        }
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              }
              return (
                <div className={`nch-row${n.hidden ? " off" : ""}`} key={n.name}>
                  <div className="nch-name">
                    <b>{n.name}</b>
                    <small>{usageText(used)}</small>
                  </div>
                  {added.includes(n.name) && <span className="badge badge-gold">New</span>}
                  <span className={`badge ${n.hidden ? "badge-neutral" : "badge-success"}`}>{n.hidden ? "Hidden" : "Showing"}</span>
                  <div className="nch-acts">
                    <button
                      type="button"
                      className="nch-link"
                      onClick={() => {
                        closeRow();
                        setEditing(n.name);
                        setEditName(n.name);
                      }}
                    >
                      Edit
                    </button>
                    <button type="button" className="nch-link" disabled={pending} onClick={() => run(() => setNicheHidden(n.name, !n.hidden), () => undefined, setAddMsgError(setAddMsg))}>
                      {n.hidden ? "Show" : "Hide"}
                    </button>
                    <button
                      type="button"
                      className={`nch-link${inUse(n.name) ? "" : " danger"}`}
                      disabled={inUse(n.name)}
                      title={inUse(n.name) ? "In use: hide it instead" : undefined}
                      onClick={() => {
                        closeRow();
                        setConfirming(n.name);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <aside className="card nch-preview">
        <h3>What users see</h3>
        <p>
          {showing.length} of {items.length} niches showing, A to Z
        </p>
        <ul>
          {showing.map((n) => (
            <li key={n.name}>{n.name}</li>
          ))}
          <li className="last">Other (campaign form only)</li>
        </ul>
      </aside>
    </div>
  );
}

const setAddMsgError = (set: (msg: { text: string; ok: boolean }) => void) => (text: string) => set({ text, ok: false });
