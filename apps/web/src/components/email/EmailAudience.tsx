"use client";

import { useState, useTransition, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { addEmailContact, addTagToEmailContacts, bulkAddEmailContacts, deleteEmailContacts, importCreatorsAsContacts, setEmailSubscribed, updateEmailContact, type EmailActionState } from "@/lib/actions/email-suite";
import type { EmailContact } from "@/lib/email-suite/types";
import { syncCaptiveContacts } from "@/lib/actions/captive-contacts";
import { TagChip, tagColor } from "@/components/whatsapp/WaContacts";
import { anchorFrom, useCloseOnOutside } from "@/components/whatsapp/popAnchor";

type FilterKey = "tag" | "status" | "source";

const SOURCE_LABEL: Record<EmailContact["source"], string> = { manual: "Added by hand", import: "Imported list", creator: "Your creators", unsubscribe: "Unsubscribed", captive_portal: "Captive Portal" };
const MAX_ROWS = 500;

/** "25-Sep-26, 11:03" */
function fmtAdded(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}-${d.toLocaleDateString("en-GB", { month: "short" })}-${String(d.getFullYear()).slice(2)}, ${p(d.getHours())}:${p(d.getMinutes())}`;
}
const initialsOf = (c: EmailContact) =>
  ((c.name || c.email).replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean).map((p) => p[0]).join("").slice(0, 2) || "?").toUpperCase();
const splitTags = (raw: string) => raw.split(",").map((t) => t.trim()).filter(Boolean);

/** One email per line, optionally with a name ("Name, email" or "email, Name"); a CSV header line is skipped. */
function parseList(raw: string): { name: string; email: string }[] {
  const out: { name: string; email: string }[] = [];
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  lines.forEach((line, i) => {
    const m = line.match(/[^\s,;"<>]+@[^\s,;"<>]+/);
    if (!m) {
      if (i > 0 || line.includes("@")) out.push({ name: "", email: line });
      return;
    }
    const name = line.replace(m[0], "").replace(/[<>"]/g, "").split(/[,;]/).map((s) => s.trim()).find(Boolean) ?? "";
    out.push({ name, email: m[0] });
  });
  return out;
}

export function EmailAudience({ contacts }: { contacts: EmailContact[] }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | "on" | "off">("");
  const [sourceFilter, setSourceFilter] = useState<"" | EmailContact["source"]>("");
  const [filterOpen, setFilterOpen] = useState<FilterKey | null>(null);
  const [addMenu, setAddMenu] = useState(false);
  const [rowMenu, setRowMenu] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<CSSProperties>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [formError, setFormError] = useState("");
  const [busy, startBusy] = useTransition();
  const [confirm, confirmNode] = useConfirm();

  const [manualOpen, setManualOpen] = useState(false);
  const [manual, setManual] = useState({ name: "", email: "", tags: "" });
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulk, setBulk] = useState({ text: "", tags: "" });
  const [editing, setEditing] = useState<EmailContact | null>(null);
  const [editForm, setEditForm] = useState({ name: "", tags: "" });
  const [tagFor, setTagFor] = useState<"selected" | string | null>(null);
  const [newTag, setNewTag] = useState("");

  useCloseOnOutside(!!rowMenu || !!filterOpen || addMenu, () => {
    setRowMenu(null);
    setFilterOpen(null);
    setAddMenu(false);
  });

  const allTags = Array.from(new Set(contacts.flatMap((c) => c.tags))).sort((a, b) => a.localeCompare(b));
  const needle = search.trim().toLowerCase();
  const filtered = contacts.filter(
    (c) =>
      (!tagFilter || c.tags.includes(tagFilter)) &&
      (!statusFilter || c.subscribed === (statusFilter === "on")) &&
      (!sourceFilter || c.source === sourceFilter) &&
      (!needle || c.email.includes(needle) || (c.name ?? "").toLowerCase().includes(needle)),
  );
  const shown = filtered.slice(0, MAX_ROWS);
  const allShownSelected = shown.length > 0 && shown.every((c) => selected.has(c.id));

  function run(fn: () => Promise<EmailActionState>, after?: () => void) {
    startBusy(async () => {
      const res = await fn();
      setNotice(res?.error ? { ok: false, text: res.error } : { ok: true, text: res?.success ?? "Done." });
      if (!res?.error) after?.();
      router.refresh();
    });
  }

  async function remove(ids: string[]) {
    if (!(await confirm({ title: "Delete contacts", message: `Delete ${ids.length} contact${ids.length === 1 ? "" : "s"}? Their email history stays in the log, but they leave your audience.`, confirmLabel: "Delete", tone: "danger" }))) return;
    run(() => deleteEmailContacts(ids), () => setSelected(new Set()));
  }

  function submit(fn: () => Promise<EmailActionState>, close: () => void) {
    setFormError("");
    startBusy(async () => {
      const res = await fn();
      if (res?.error) return setFormError(res.error);
      close();
      setNotice({ ok: true, text: res?.success ?? "Done." });
      router.refresh();
    });
  }

  const toggleAll = () => setSelected(allShownSelected ? new Set() : new Set(shown.map((c) => c.id)));
  const toggleOne = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const filters: { key: FilterKey; label: string; on: boolean; options: { value: string; label: string }[]; value: string; set: (v: string) => void }[] = [
    { key: "tag", label: "Tags", on: !!tagFilter, value: tagFilter, set: setTagFilter, options: [{ value: "", label: "All tags" }, ...allTags.map((t) => ({ value: t, label: t }))] },
    {
      key: "status",
      label: "Status",
      on: !!statusFilter,
      value: statusFilter,
      set: (v) => setStatusFilter(v as "" | "on" | "off"),
      options: [
        { value: "", label: "All" },
        { value: "on", label: "Subscribed" },
        { value: "off", label: "Unsubscribed" },
      ],
    },
    {
      key: "source",
      label: "Source",
      on: !!sourceFilter,
      value: sourceFilter,
      set: (v) => setSourceFilter(v as "" | EmailContact["source"]),
      options: [{ value: "", label: "All sources" }, ...(Object.keys(SOURCE_LABEL) as EmailContact["source"][]).map((s) => ({ value: s, label: SOURCE_LABEL[s] }))],
    },
  ];

  const subscribedCount = contacts.filter((c) => c.subscribed).length;
  const bulkCount = bulkOpen ? parseList(bulk.text).length : 0;

  return (
    <div className="wa-page">
      {confirmNode}
      <section className="wa-card wa-cl">
        <header className="wa-cl-head">
          <div>
            <h2>Audience</h2>
            <p>
              Everyone you can email, in one place. {subscribedCount.toLocaleString("en-IN")} of {contacts.length.toLocaleString("en-IN")} are subscribed.
            </p>
          </div>
          <span className="wa-menu-wrap">
            <button type="button" className="wa-cl-add" onClick={() => setAddMenu((v) => !v)} aria-expanded={addMenu}>
              <Icon name="plus" size={14} /> Add Contact <Icon name="chevronDown" size={13} />
            </button>
            {addMenu && (
              <span className="wa-menu">
                <button type="button" onClick={() => { setAddMenu(false); setFormError(""); setManual({ name: "", email: "", tags: "" }); setManualOpen(true); }}>
                  <Icon name="plus" size={13} /> Add Manually
                </button>
                <button type="button" onClick={() => { setAddMenu(false); setFormError(""); setBulk({ text: "", tags: "" }); setBulkOpen(true); }}>
                  <Icon name="upload" size={13} /> Bulk Add
                </button>
                <button type="button" disabled={busy} onClick={() => { setAddMenu(false); run(importCreatorsAsContacts); }}>
                  <Icon name="creators" size={13} /> Import My Creators
                </button>
                <button type="button" disabled={busy} onClick={() => { setAddMenu(false); run(syncCaptiveContacts); }}>
                  <Icon name="wifi" size={13} /> Sync from Captive Portal
                </button>
              </span>
            )}
          </span>
        </header>

        <div className="wa-cl-filters">
          <label className="wa-cl-search">
            <Icon name="search" size={15} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or email" aria-label="Search audience" />
          </label>
          {filters.map((f) => (
            <span className="wa-menu-wrap" key={f.key}>
              <button
                type="button"
                className={`wa-cl-filter${f.on ? " on" : ""}`}
                aria-haspopup="listbox"
                aria-expanded={filterOpen === f.key}
                onClick={(e) => {
                  setAnchor(anchorFrom(e.currentTarget, "left"));
                  setFilterOpen(filterOpen === f.key ? null : f.key);
                }}
              >
                {f.on ? f.options.find((o) => o.value === f.value)?.label : f.label} <Icon name="chevronDown" size={12} />
              </button>
              {filterOpen === f.key && (
                <span className="wa-menu wa-cl-menu fixed" style={anchor} role="listbox" aria-label={f.label}>
                  {f.options.map((o) => (
                    <button type="button" role="option" aria-selected={f.value === o.value} key={o.value || "all"} className={f.value === o.value ? "on" : ""} onClick={() => { f.set(o.value); setFilterOpen(null); }}>
                      <span>{o.label}</span>
                      {f.value === o.value && <Icon name="check" size={12} />}
                    </button>
                  ))}
                </span>
              )}
            </span>
          ))}
        </div>

        {notice && <div className={`wa-notice ${notice.ok ? "ok" : "err"} em-notice`}>{notice.text}</div>}

        {selected.size > 0 && (
          <div className="wa-selection">
            <b>
              {selected.size} contact{selected.size === 1 ? "" : "s"} selected
            </b>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setNewTag(""); setTagFor("selected"); }}>
              <Icon name="flag" size={12} /> Add Tag
            </button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => run(() => setEmailSubscribed([...selected], false), () => setSelected(new Set()))}>
              Unsubscribe
            </button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => run(() => setEmailSubscribed([...selected], true), () => setSelected(new Set()))}>
              Resubscribe
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelected(new Set(filtered.map((c) => c.id)))}>
              Select All
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelected(new Set())}>
              Deselect All
            </button>
            <button type="button" className="btn btn-secondary btn-sm wa-danger" disabled={busy} onClick={() => void remove([...selected])}>
              <Icon name="trash" size={12} /> Delete
            </button>
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="wa-need">
            <Icon name="users" size={32} />
            <b>{contacts.length === 0 ? "No contacts yet" : "No matches"}</b>
            <p className="wa-muted">{contacts.length === 0 ? "Add people one by one, paste a whole list with Bulk Add, or import the creators you have unlocked." : "Try a different search or filter."}</p>
          </div>
        ) : (
          <>
            <div className="wa-table-scroll">
              <table className="wa-cl-table">
                <thead>
                  <tr>
                    <th className="wa-check">
                      <input type="checkbox" checked={allShownSelected} onChange={toggleAll} aria-label="Select all contacts" />
                    </th>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Tags</th>
                    <th>Status</th>
                    <th>Source</th>
                    <th>Added by</th>
                    <th aria-hidden />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((c) => {
                    const tint = tagColor(c.name || c.email);
                    return (
                      <tr key={c.id} className={`${selected.has(c.id) ? "is-selected" : ""}${rowMenu === c.id ? " is-menu" : ""}`}>
                        <td className="wa-check">
                          <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggleOne(c.id)} aria-label={`Select ${c.name || c.email}`} />
                        </td>
                        <td>
                          <span className="wa-cl-person">
                            <span className="wa-cl-av" style={{ color: tint }} aria-hidden>
                              {initialsOf(c)}
                            </span>
                            <b>{c.name || <span className="wa-muted">No name</span>}</b>
                          </span>
                        </td>
                        <td>
                          <span className="em-email">{c.email}</span>
                        </td>
                        <td>
                          <span className="wa-tags">
                            {c.tags.slice(0, 2).map((t) => (
                              <TagChip key={t} name={t} />
                            ))}
                            {c.tags.length > 2 && <span className="wa-muted" title={c.tags.slice(2).join(", ")}>+{c.tags.length - 2}</span>}
                            <button type="button" className="wa-tag-add" aria-label={`Add tag to ${c.name || c.email}`} onClick={() => { setNewTag(""); setTagFor(c.id); }}>
                              <Icon name="plus" size={12} />
                            </button>
                          </span>
                        </td>
                        <td>
                          {c.subscribed ? (
                            <span className="wa-cl-pill rel">Subscribed</span>
                          ) : (
                            <span className="wa-cl-pill out" title={c.unsubscribed_at ? `Unsubscribed ${fmtAdded(c.unsubscribed_at)}. Campaigns skip this address.` : "Campaigns skip this address"}>
                              Unsubscribed
                            </span>
                          )}
                        </td>
                        <td>
                          <span className="wa-muted">{SOURCE_LABEL[c.source]}</span>
                        </td>
                        <td>
                          <span className="wa-cl-added">
                            <b>{c.addedBy ?? "—"}</b>
                            <small>{fmtAdded(c.created_at)}</small>
                          </span>
                        </td>
                        <td className="wa-act-cell">
                          <span className="wa-row-pill wa-menu-wrap">
                            <button type="button" aria-label={`Edit ${c.name || c.email}`} onClick={() => { setFormError(""); setEditForm({ name: c.name ?? "", tags: c.tags.join(", ") }); setEditing(c); }}>
                              <Icon name="edit" size={14} /> Edit
                            </button>
                            <button
                              type="button"
                              aria-label="More actions"
                              aria-haspopup="menu"
                              aria-expanded={rowMenu === c.id}
                              onClick={(e) => {
                                setAnchor(anchorFrom(e.currentTarget, "right", 180));
                                setRowMenu(rowMenu === c.id ? null : c.id);
                              }}
                            >
                              <Icon name="moreHoriz" size={16} />
                            </button>
                            {rowMenu === c.id && (
                              <span className="wa-menu fixed" style={anchor} role="menu">
                                <button type="button" role="menuitem" onClick={() => { setRowMenu(null); setNewTag(""); setTagFor(c.id); }}>
                                  <Icon name="flag" size={13} /> Add tag
                                </button>
                                <button type="button" role="menuitem" onClick={() => { setRowMenu(null); run(() => setEmailSubscribed([c.id], !c.subscribed)); }}>
                                  <Icon name={c.subscribed ? "stopCircle" : "refresh"} size={13} /> {c.subscribed ? "Unsubscribe" : "Resubscribe"}
                                </button>
                                <button type="button" role="menuitem" className="danger" onClick={() => { setRowMenu(null); void remove([c.id]); }}>
                                  <Icon name="trash" size={13} /> Delete contact
                                </button>
                              </span>
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="wa-cl-foot">
              Showing {filtered.length > MAX_ROWS ? `the first ${MAX_ROWS} of ${filtered.length.toLocaleString("en-IN")}` : `all ${filtered.length}`} contact{filtered.length === 1 ? "" : "s"}
            </p>
          </>
        )}
      </section>

      <Modal open={manualOpen} onClose={() => setManualOpen(false)} title="Add Contact">
        <div className="field">
          <label htmlFor="ec_name">Name</label>
          <input id="ec_name" value={manual.name} onChange={(e) => setManual((p) => ({ ...p, name: e.target.value.slice(0, 80) }))} placeholder="e.g. Ramesh Kumar" autoFocus />
        </div>
        <div className="field">
          <label htmlFor="ec_email">
            Email <span className="req">*</span>
          </label>
          <input id="ec_email" type="email" value={manual.email} onChange={(e) => setManual((p) => ({ ...p, email: e.target.value.slice(0, 200) }))} placeholder="ramesh@example.com" />
          <div className="hint">Only add people who agreed to hear from you by email.</div>
        </div>
        <div className="field">
          <label htmlFor="ec_tags">Tags</label>
          <input id="ec_tags" value={manual.tags} onChange={(e) => setManual((p) => ({ ...p, tags: e.target.value }))} placeholder="vip, delhi" />
          <div className="hint">Comma separated. Use tags to send a campaign to just one group.</div>
        </div>
        {formError && <div className="wa-notice err">{formError}</div>}
        <div className="wa-form-actions end">
          <button type="button" className="btn btn-secondary" onClick={() => setManualOpen(false)} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-gold" disabled={busy} onClick={() => submit(() => addEmailContact({ name: manual.name, email: manual.email, tags: splitTags(manual.tags) }), () => setManualOpen(false))}>
            {busy ? "Saving…" : "Add Contact"}
          </button>
        </div>
      </Modal>

      <Modal open={bulkOpen} onClose={() => setBulkOpen(false)} title="Bulk Add Contacts" wide>
        <p className="wa-muted">Paste one person per line as “Name, email”, or just the email. You can also upload a CSV. Addresses already saved are skipped.</p>
        <div className="wa-toolbar-actions">
          <label className="btn btn-secondary btn-sm em-file">
            <Icon name="upload" size={12} /> Upload CSV
            <input
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                if (file.size > 2_000_000) return setFormError("That file is too large (2 MB at most).");
                const content = await file.text();
                setBulk((p) => ({ ...p, text: p.text ? `${p.text}\n${content}` : content }));
              }}
            />
          </label>
        </div>
        <div className="field">
          <textarea value={bulk.text} onChange={(e) => setBulk((p) => ({ ...p, text: e.target.value }))} rows={9} placeholder={"Aditi Sharma, aditi@example.com\nrohan@example.com"} aria-label="Contacts to add" />
        </div>
        <div className="field">
          <label htmlFor="eb_tags">Tags for everyone in this list</label>
          <input id="eb_tags" value={bulk.tags} onChange={(e) => setBulk((p) => ({ ...p, tags: e.target.value }))} placeholder="newsletter" />
        </div>
        {formError && <div className="wa-notice err">{formError}</div>}
        <div className="wa-form-actions end">
          <button type="button" className="btn btn-secondary" onClick={() => setBulkOpen(false)} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-gold" disabled={busy || !bulk.text.trim()} onClick={() => submit(() => bulkAddEmailContacts({ rows: parseList(bulk.text), tags: splitTags(bulk.tags) }), () => setBulkOpen(false))}>
            {busy ? "Adding…" : bulkCount ? `Add ${bulkCount} Contact${bulkCount === 1 ? "" : "s"}` : "Add Contacts"}
          </button>
        </div>
      </Modal>

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit Contact">
        <div className="field">
          <label htmlFor="ee_email">Email</label>
          <input id="ee_email" value={editing?.email ?? ""} disabled readOnly />
        </div>
        <div className="field">
          <label htmlFor="ee_name">Name</label>
          <input id="ee_name" value={editForm.name} onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value.slice(0, 80) }))} autoFocus />
        </div>
        <div className="field">
          <label htmlFor="ee_tags">Tags</label>
          <input id="ee_tags" value={editForm.tags} onChange={(e) => setEditForm((p) => ({ ...p, tags: e.target.value }))} placeholder="vip, delhi" />
          <div className="hint">Comma separated.</div>
        </div>
        {formError && <div className="wa-notice err">{formError}</div>}
        <div className="wa-form-actions end">
          <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-gold" disabled={busy} onClick={() => editing && submit(() => updateEmailContact(editing.id, { name: editForm.name, tags: splitTags(editForm.tags) }), () => setEditing(null))}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </Modal>

      <Modal open={!!tagFor} onClose={() => setTagFor(null)} title="Add Tag">
        <div className="field">
          <label htmlFor="et_tag">Tag</label>
          <input id="et_tag" list="em_all_tags" value={newTag} maxLength={30} onChange={(e) => setNewTag(e.target.value)} placeholder="e.g. vip" autoFocus />
          <datalist id="em_all_tags">
            {allTags.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          <div className="hint">{tagFor === "selected" ? `Applied to the ${selected.size} selected contacts.` : "Applied to this contact."}</div>
        </div>
        {formError && <div className="wa-notice err">{formError}</div>}
        <div className="wa-form-actions end">
          <button type="button" className="btn btn-secondary" onClick={() => setTagFor(null)} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-gold"
            disabled={busy || !newTag.trim()}
            onClick={() => tagFor && submit(() => addTagToEmailContacts(tagFor === "selected" ? [...selected] : [tagFor], newTag), () => setTagFor(null))}
          >
            {busy ? "Saving…" : "Add Tag"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
