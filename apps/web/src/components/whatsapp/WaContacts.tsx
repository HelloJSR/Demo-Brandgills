"use client";

import { useMemo, useState, useTransition, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { addWaContact, deleteWaContacts, importWaContacts, openWaConversation, setWaContactOptIn, tagWaContacts, updateWaContact, type WaImportResult } from "@/lib/actions/whatsapp";
import type { WaContactSend } from "@/lib/whatsapp/data";
import { syncCaptiveContacts } from "@/lib/actions/captive-contacts";
import { WA_LABEL_COLORS, formatPhone, type WaContact } from "@/lib/whatsapp/types";
import { RECIPIENT_STATUS, fmtWhen } from "@/components/whatsapp/status";
import { anchorFrom, useCloseOnOutside } from "@/components/whatsapp/popAnchor";

type Option = { value: string; label: string; dot?: string };

/** "25-Sep-26, 11:03:13", the way the contact list shows when someone was added. */
function fmtAdded(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}-${d.toLocaleDateString("en-GB", { month: "short" })}-${String(d.getFullYear()).slice(2)}, ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
const initialsOf = (name: string | null) =>
  (name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
const isLeadContact = (c: WaContact) => c.tags.some((t) => t.toLowerCase() === "lead");
const addedLabel = (c: WaContact) => c.addedBy ?? (c.source === "inbound" ? "Messaged you first" : c.source === "captive_portal" ? "Captive Portal" : "—");

const NO_TAG = "__no_tag__";
const HAS_TAG = "__has_tag__";
const MAX_VISIBLE_TAGS = 2;

/** The same tag always gets the same colour. */
export function tagColor(name: string): string {
  let hash = 0;
  for (const ch of name.toLowerCase()) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return WA_LABEL_COLORS[hash % WA_LABEL_COLORS.length];
}

export function TagChip({ name, onRemove }: { name: string; onRemove?: () => void }) {
  return (
    <span className="wa-tag" style={{ color: tagColor(name) }}>
      <i>{name}</i>
      {onRemove && (
        <button type="button" onClick={onRemove} title="Remove tag" aria-label={`Remove tag ${name}`}>
          <Icon name="close" size={9} />
        </button>
      )}
    </span>
  );
}

// Minimal RFC-4180 CSV parser: quoted fields, escaped quotes ("") and commas / newlines inside quotes.
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((f) => f.trim())) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim())) rows.push(row);
  return rows;
}
const isNameHeader = (s: string) => /^(full\s*)?name$|^contact\s*name$/i.test(s.trim());
const isPhoneHeader = (s: string) => /mobile|phone|number|whatsapp/i.test(s);

export function WaContacts({
  contacts,
  sends,
  inboxHref = "/brand/marketing/whatsapp/inbox",
}: {
  contacts: WaContact[];
  sends: Record<string, WaContactSend[]>;
  /** Where "Message" opens the chat; null (AI Content Studio while the Inbox is not open) = WhatsApp itself. */
  inboxHref?: string | null;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, startBusy] = useTransition();
  const [confirm, confirmNode] = useConfirm();

  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState<"" | "contact" | "lead">("");
  const [relFilter, setRelFilter] = useState<"" | "in" | "out">("");
  const [addedFilter, setAddedFilter] = useState("");
  const [campaignFilter, setCampaignFilter] = useState("");
  const [dateFilter, setDateFilter] = useState<"" | "today" | "7d" | "30d" | "custom">("");
  // "Custom dates": added between these two days (YYYY-MM-DD, either may be empty).
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [filterOpen, setFilterOpen] = useState<string | null>(null);
  const [loadedAt] = useState(() => Date.now());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [tagPopover, setTagPopover] = useState<string | null>(null);
  const [sendsPopover, setSendsPopover] = useState<string | null>(null);
  const [rowMenu, setRowMenu] = useState<string | null>(null);
  const [newTag, setNewTag] = useState("");

  const [addMenu, setAddMenu] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manual, setManual] = useState({ name: "", phone: "" });
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkTags, setBulkTags] = useState("");
  const [bulkResult, setBulkResult] = useState<WaImportResult | null>(null);
  const [editing, setEditing] = useState<WaContact | null>(null);
  const [editForm, setEditForm] = useState({ name: "", phone: "" });
  const [formError, setFormError] = useState("");
  const [viewSelected, setViewSelected] = useState(false);
  const [bulkTag, setBulkTag] = useState("");

  // One popover at a time, placed against the viewport so the table never clips it.
  const [anchor, setAnchor] = useState<CSSProperties>({});
  useCloseOnOutside(!!(tagPopover || sendsPopover || rowMenu || addMenu || filterOpen), () => {
    setFilterOpen(null);
    setTagPopover(null);
    setSendsPopover(null);
    setRowMenu(null);
    setAddMenu(false);
  });

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of contacts) for (const t of c.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    return Array.from(counts, ([tag, count]) => ({ tag, count })).sort((a, b) => a.tag.localeCompare(b.tag));
  }, [contacts]);
  const noTag = contacts.filter((c) => c.tags.length === 0).length;
  const campaignNames = useMemo(() => Array.from(new Set(Object.values(sends).flatMap((list) => list.map((h) => h.name)))).sort((a, b) => a.localeCompare(b)), [sends]);
  const addedByNames = useMemo(() => Array.from(new Set(contacts.map(addedLabel).filter((n) => n !== "—"))).sort((a, b) => a.localeCompare(b)), [contacts]);
  const DAY = 86_400_000;

  const needle = search.trim().toLowerCase();
  const digits = needle.replace(/\D/g, "");
  const filtered = contacts.filter((c) => {
    if (tagFilter === NO_TAG ? c.tags.length !== 0 : tagFilter === HAS_TAG ? c.tags.length === 0 : tagFilter && !c.tags.includes(tagFilter)) return false;
    if (typeFilter === "lead" ? !isLeadContact(c) : typeFilter === "contact" && isLeadContact(c)) return false;
    if (relFilter === "in" ? !c.opted_in : relFilter === "out" && c.opted_in) return false;
    if (addedFilter && addedLabel(c) !== addedFilter) return false;
    if (campaignFilter && !(sends[c.phone] ?? []).some((h) => h.name === campaignFilter)) return false;
    if (dateFilter === "custom") {
      const d = new Date(c.created_at);
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      if ((dateFrom && day < dateFrom) || (dateTo && day > dateTo)) return false;
    } else if (dateFilter) {
      const age = loadedAt - new Date(c.created_at).getTime();
      if (age > (dateFilter === "today" ? DAY : dateFilter === "7d" ? 7 * DAY : 30 * DAY)) return false;
    }
    if (!needle) return true;
    return (c.name ?? "").toLowerCase().includes(needle) || (digits.length > 2 && c.phone.includes(digits));
  });
  const selectedPeople = contacts.filter((c) => selected.has(c.id));
  const allShownSelected = filtered.length > 0 && filtered.every((c) => selected.has(c.id));

  const flash = (res: { error?: string; success?: string } | undefined) => {
    if (res?.error) setNotice({ ok: false, text: res.error });
    else if (res?.success) setNotice({ ok: true, text: res.success });
    router.refresh();
  };
  const run = (fn: () => Promise<{ error?: string; success?: string } | undefined>) => startBusy(async () => flash(await fn()));

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function message(c: WaContact) {
    if (!inboxHref) {
      window.open(`https://wa.me/${c.phone}`, "_blank", "noopener,noreferrer");
      return;
    }
    startBusy(async () => {
      const res = await openWaConversation(c.id);
      if (res.id) router.push(`${inboxHref}?c=${res.id}`);
      else setNotice({ ok: false, text: res.error ?? "Could not open the chat." });
    });
  }

  function saveManual() {
    setFormError("");
    if (!manual.name.trim() || !manual.phone.trim()) return setFormError("Name and mobile number are required");
    startBusy(async () => {
      const res = await addWaContact({ name: manual.name, phone: manual.phone });
      if (res?.error) return setFormError(res.error);
      setManualOpen(false);
      setManual({ name: "", phone: "" });
      flash(res);
    });
  }

  function saveEdit() {
    if (!editing) return;
    setFormError("");
    if (!editForm.name.trim() || !editForm.phone.trim()) return setFormError("Name and mobile number are required");
    startBusy(async () => {
      const res = await updateWaContact(editing.id, editForm);
      if (res?.error) return setFormError(res.error);
      setEditing(null);
      flash(res);
    });
  }

  // CSV upload: picks the Name / Mobile columns (by header if present, else the first two) and drops the rows into the box for review.
  async function pickCsv(file: File | undefined) {
    if (!file) return;
    const records = parseCsv((await file.text()).replace(/^﻿/, ""));
    if (!records.length) return setFormError("CSV file is empty");
    let nameIdx = 0;
    let phoneIdx = 1;
    let start = 0;
    const header = records[0].map((h) => h.trim().toLowerCase());
    const hIdx = header.findIndex(isNameHeader);
    const mIdx = header.findIndex(isPhoneHeader);
    if (hIdx !== -1 || mIdx !== -1) {
      start = 1;
      if (hIdx !== -1) nameIdx = hIdx;
      if (mIdx !== -1) phoneIdx = mIdx;
    }
    const lines = records
      .slice(start)
      .map((r) => [(r[nameIdx] ?? "").trim().replace(/,/g, " "), (r[phoneIdx] ?? "").trim()])
      .filter(([n, m]) => n || m)
      .map(([n, m]) => `${n}, ${m}`);
    if (!lines.length) return setFormError("No contacts found in CSV");
    setFormError("");
    setBulkText((prev) => (prev.trim() ? `${prev.trim()}\n` : "") + lines.join("\n"));
  }

  function downloadSample() {
    const url = URL.createObjectURL(new Blob(["Name,Mobile Number\nRamesh Kumar,+919876543210\nPriya Sharma,+971501234567\n"], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "contacts_sample.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  // Pasted rows of "Name, Mobile" (comma or tab separated), one per line: the shape of a copy-paste from a spreadsheet.
  function saveBulk() {
    const rows = bulkText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.split(/\t|,/).map((p) => p.trim());
        // A line with just a number is fine too.
        return parts.length === 1 ? { name: "", phone: parts[0] } : { name: parts[0], phone: parts[1] ?? "" };
      })
      .filter((r) => !(isNameHeader(r.name) && isPhoneHeader(r.phone)));
    if (!rows.length) return setFormError("Paste at least one contact");
    setFormError("");
    startBusy(async () => {
      const res = await importWaContacts(rows, bulkTags.split(","));
      if (res.error) return setFormError(res.error);
      setBulkResult(res);
      setBulkText("");
      router.refresh();
    });
  }

  async function remove(ids: string[]) {
    const n = ids.length;
    if (!(await confirm({ title: "Delete contacts", message: `Delete ${n} contact${n === 1 ? "" : "s"}? Their chat history is deleted too. This cannot be undone.`, confirmLabel: "Delete", tone: "danger" }))) return;
    startBusy(async () => {
      const res = await deleteWaContacts(ids);
      setSelected((prev) => new Set([...prev].filter((id) => !ids.includes(id))));
      flash(res);
    });
  }

  const tagOptions: Option[] = [
    { value: "", label: `All (${contacts.length})` },
    { value: NO_TAG, label: `No Tag (${noTag})` },
    { value: HAS_TAG, label: `Has Tag (${contacts.length - noTag})` },
    ...allTags.map((t) => ({ value: t.tag, label: `${t.tag} (${t.count})`, dot: tagColor(t.tag) })),
  ];
  const filters: { key: string; label: string; value: string; options: Option[]; set: (v: string) => void }[] = [
    { key: "tags", label: "Tags", value: tagFilter, options: tagOptions, set: setTagFilter },
    {
      key: "type",
      label: "Type",
      value: typeFilter,
      options: [
        { value: "", label: "All types" },
        { value: "contact", label: "Contact" },
        { value: "lead", label: "Lead" },
      ],
      set: (v) => setTypeFilter(v as "" | "contact" | "lead"),
    },
    {
      key: "relation",
      label: "Relation",
      value: relFilter,
      options: [
        { value: "", label: "All" },
        { value: "in", label: "Subscribed" },
        { value: "out", label: "Opted out" },
      ],
      set: (v) => setRelFilter(v as "" | "in" | "out"),
    },
    { key: "added", label: "Added by", value: addedFilter, options: [{ value: "", label: "Anyone" }, ...addedByNames.map((n) => ({ value: n, label: n }))], set: setAddedFilter },
    { key: "campaign", label: "Campaign", value: campaignFilter, options: [{ value: "", label: "Any campaign" }, ...campaignNames.map((n) => ({ value: n, label: n }))], set: setCampaignFilter },
    {
      key: "date",
      label: "Date added",
      value: dateFilter,
      options: [
        { value: "", label: "Any time" },
        { value: "today", label: "Last 24 hours" },
        { value: "7d", label: "Last 7 days" },
        { value: "30d", label: "Last 30 days" },
        { value: "custom", label: "Custom dates…" },
      ],
      set: (v) => setDateFilter(v as "" | "today" | "7d" | "30d" | "custom"),
    },
  ];

  return (
    <div className="wa-page">
      {confirmNode}
      {notice && <div className={`wa-notice ${notice.ok ? "ok" : "err"}`}>{notice.text}</div>}

      <section className="wa-card wa-cl">
        <header className="wa-cl-head">
          <div>
            <h2>Contact List</h2>
            <p>Everyone you can message on WhatsApp, with a mobile number, in one place.</p>
          </div>
          <span className="wa-menu-wrap">
            <button type="button" className="wa-cl-add" onClick={() => setAddMenu((v) => !v)} aria-expanded={addMenu}>
              <Icon name="plus" size={15} /> Add Contact <Icon name="chevronDown" size={13} />
            </button>
            {addMenu && (
              <span className="wa-menu">
                <button
                  type="button"
                  onClick={() => {
                    setAddMenu(false);
                    setFormError("");
                    setManualOpen(true);
                  }}
                >
                  <Icon name="plus" size={13} /> Add Manually
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddMenu(false);
                    setFormError("");
                    setBulkResult(null);
                    setBulkOpen(true);
                  }}
                >
                  <Icon name="upload" size={13} /> Bulk Add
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
            <Icon name="search" size={16} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or mobile" aria-label="Search contacts" />
          </label>
          {filters.map((f) => {
            const current = f.options.find((o) => o.value === f.value);
            const active = f.value !== "";
            return (
              <span className="wa-menu-wrap" key={f.key}>
                <button
                  type="button"
                  className={`wa-cl-filter${active ? " on" : ""}`}
                  aria-haspopup="listbox"
                  aria-expanded={filterOpen === f.key}
                  onClick={(e) => {
                    setAnchor(anchorFrom(e.currentTarget, "left"));
                    setFilterOpen(filterOpen === f.key ? null : f.key);
                  }}
                >
                  {f.key === "date" && f.value === "custom"
                    ? `${f.label}: ${dateFrom || "…"} – ${dateTo || "…"}`
                    : active && current
                      ? `${f.label}: ${current.label.replace(/ \(\d+\)$/, "")}`
                      : f.label}{" "}
                  <Icon name="chevronDown" size={13} />
                </button>
                {filterOpen === f.key && (
                  <span className="wa-menu wa-cl-menu fixed" style={anchor} role="listbox" aria-label={f.label}>
                    {f.options.map((o) => (
                      <button
                        key={o.value || "all"}
                        type="button"
                        role="option"
                        aria-selected={o.value === f.value}
                        className={o.value === f.value ? "on" : ""}
                        onClick={() => {
                          f.set(o.value);
                          setFilterOpen(null);
                        }}
                      >
                        {o.dot && <i className="wa-dot" style={{ background: o.dot }} />}
                        <span>{o.label}</span>
                        {o.value === f.value && <Icon name="check" size={12} />}
                      </button>
                    ))}
                  </span>
                )}
              </span>
            );
          })}
          {dateFilter === "custom" && (
            <span className="wa-cl-dates">
              <input type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} aria-label="Added from" />
              <span>to</span>
              <input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} aria-label="Added to" />
            </span>
          )}
        </div>

        {selected.size > 0 && (
          <div className="wa-selection">
            <b>
              {selected.size} contact{selected.size === 1 ? "" : "s"} selected
            </b>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setViewSelected(true)}>
              <Icon name="eye" size={12} /> View Selected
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
            <p className="wa-muted">{contacts.length === 0 ? "Add people one by one, or paste / upload a whole list with Bulk Add." : "Try a different search or filter."}</p>
          </div>
        ) : (
          <>
            <div className="wa-table-scroll">
              <table className="wa-cl-table">
                <thead>
                  <tr>
                    <th className="wa-check">
                      <input type="checkbox" checked={allShownSelected} onChange={() => setSelected((prev) => (allShownSelected ? new Set([...prev].filter((id) => !filtered.some((c) => c.id === id))) : new Set([...prev, ...filtered.map((c) => c.id)])))} aria-label="Select all shown" />
                    </th>
                    <th>Name</th>
                    <th>Mobile Number</th>
                    <th>Type</th>
                    <th>Tags</th>
                    <th>Campaigns Sent</th>
                    <th>
                      Contact
                      <br />
                      Relation
                    </th>
                    <th>Contact Added By</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice(0, 500).map((c) => {
                    const open = expanded.has(c.id);
                    const visible = open ? c.tags : c.tags.slice(0, MAX_VISIBLE_TAGS);
                    const hidden = c.tags.length - visible.length;
                    const history = sends[c.phone] ?? [];
                    const tint = tagColor(c.name || c.phone);
                    const lead = isLeadContact(c);
                    return (
                      <tr key={c.id} className={`${selected.has(c.id) ? "is-selected" : ""}${rowMenu === c.id ? " is-menu" : ""}`}>
                        <td className="wa-check">
                          <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} aria-label={`Select ${c.name || c.phone}`} />
                        </td>
                        <td>
                          <span className="wa-cl-person">
                            <span className="wa-cl-av" style={{ color: tint }} aria-hidden>
                              {initialsOf(c.name) || <Icon name="creators" size={15} />}
                            </span>
                            <b>{c.name || "Unnamed"}</b>
                          </span>
                        </td>
                        <td>
                          <span className="wa-cl-phone">
                            {formatPhone(c.phone).replace(/\s+/g, "")}
                            <button type="button" className="wa-wa-btn" disabled={busy} onClick={() => message(c)} title="Message on WhatsApp" aria-label={`Message ${c.name || c.phone} on WhatsApp`}>
                              <Icon name="chat" size={13} />
                            </button>
                          </span>
                        </td>
                        <td>
                          <span className={`wa-cl-pill ${lead ? "lead" : "contact"}`}>{lead ? "Lead" : "Contact"}</span>
                        </td>
                        <td>
                          <span className="wa-tags wa-menu-wrap">
                            {visible.map((t) => (
                              <TagChip key={t} name={t} onRemove={() => run(() => tagWaContacts([c.id], t, true))} />
                            ))}
                            {hidden > 0 && (
                              <button type="button" className="wa-link-btn" onClick={() => setExpanded((prev) => new Set(prev).add(c.id))} title="Show all tags">
                                +{hidden} more
                              </button>
                            )}
                            {open && c.tags.length > MAX_VISIBLE_TAGS && (
                              <button
                                type="button"
                                className="wa-link-btn"
                                onClick={() =>
                                  setExpanded((prev) => {
                                    const next = new Set(prev);
                                    next.delete(c.id);
                                    return next;
                                  })
                                }
                              >
                                Show less
                              </button>
                            )}
                            <button
                              type="button"
                              className="wa-tag-add"
                              onClick={(e) => {
                                setNewTag("");
                                setAnchor(anchorFrom(e.currentTarget, "left"));
                                setTagPopover(tagPopover === c.id ? null : c.id);
                              }}
                              title="Add tag"
                              aria-label={`Add a tag to ${c.name || c.phone}`}
                            >
                              <Icon name="plus" size={12} />
                            </button>
                            {tagPopover === c.id && (
                              <span className="wa-menu wa-tag-menu fixed" style={anchor}>
                                <span className="wa-tags">
                                  {allTags
                                    .filter((t) => !c.tags.includes(t.tag))
                                    .map((t) => (
                                      <button
                                        key={t.tag}
                                        type="button"
                                        className="wa-tag"
                                        style={{ color: tagColor(t.tag) }}
                                        onClick={() => {
                                          setTagPopover(null);
                                          run(() => tagWaContacts([c.id], t.tag));
                                        }}
                                      >
                                        <i>{t.tag}</i>
                                      </button>
                                    ))}
                                </span>
                                <span className="wa-inline-form">
                                  <input value={newTag} onChange={(e) => setNewTag(e.target.value.slice(0, 30))} placeholder="New tag name" aria-label="New tag name" />
                                  <button
                                    type="button"
                                    className="btn btn-gold btn-sm"
                                    disabled={busy || !newTag.trim()}
                                    onClick={() => {
                                      setTagPopover(null);
                                      run(() => tagWaContacts([c.id], newTag));
                                    }}
                                  >
                                    Add
                                  </button>
                                </span>
                              </span>
                            )}
                          </span>
                        </td>
                        <td>
                          {history.length === 0 ? (
                            <span className="wa-muted">—</span>
                          ) : (
                            <span className="wa-menu-wrap">
                              <button
                                type="button"
                                className="wa-sent-btn"
                                onClick={(e) => {
                                  setAnchor(anchorFrom(e.currentTarget, "left"));
                                  setSendsPopover(sendsPopover === c.id ? null : c.id);
                                }}
                              >
                                <Icon name="send" size={13} />
                                <span>{history[0].name}</span>
                                {history.length > 1 && <em>+{history.length - 1}</em>}
                              </button>
                              {sendsPopover === c.id && (
                                <span className="wa-menu wide fixed" style={anchor}>
                                  {history.map((h, i) => (
                                    <span className="wa-menu-row" key={`${h.campaignId}-${i}`}>
                                      <span>
                                        <b>{h.name}</b>
                                        <small>{fmtWhen(h.sentAt)}</small>
                                      </span>
                                      <span className={`badge badge-${RECIPIENT_STATUS[h.status as keyof typeof RECIPIENT_STATUS]?.tone ?? "neutral"}`}>{h.status}</span>
                                    </span>
                                  ))}
                                </span>
                              )}
                            </span>
                          )}
                        </td>
                        <td>
                          {c.opted_in ? (
                            <span className="wa-cl-pill rel">Subscribed</span>
                          ) : (
                            <span className="wa-cl-pill out" title={c.opt_out_reason ? `${c.opt_out_reason}. Campaigns skip this number.` : "Campaigns skip this number"}>
                              Opted out
                            </span>
                          )}
                        </td>
                        <td>
                          <span className="wa-cl-added">
                            <b>{addedLabel(c)}</b>
                            <small suppressHydrationWarning>{fmtAdded(c.created_at)}</small>
                          </span>
                        </td>
                        <td className="wa-act-cell">
                          <span className="wa-row-pill wa-menu-wrap">
                            <button
                              type="button"
                              onClick={() => {
                                setFormError("");
                                setEditForm({ name: c.name ?? "", phone: formatPhone(c.phone) });
                                setEditing(c);
                              }}
                              aria-label={`Edit ${c.name || c.phone}`}
                            >
                              <Icon name="edit" size={14} /> Edit
                            </button>
                            <button type="button" className="wa-wa-btn solid" disabled={busy} onClick={() => message(c)} title="Message on WhatsApp" aria-label={`Message ${c.name || c.phone} on WhatsApp`}>
                              <Icon name="chat" size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                setAnchor(anchorFrom(e.currentTarget, "right"));
                                setRowMenu(rowMenu === c.id ? null : c.id);
                              }}
                              aria-label="More actions"
                              aria-haspopup="menu"
                              aria-expanded={rowMenu === c.id}
                            >
                              <Icon name="moreHoriz" size={16} />
                            </button>
                            {rowMenu === c.id && (
                              <span className="wa-menu fixed" style={anchor} role="menu">
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setRowMenu(null);
                                    setNewTag("");
                                    setTagPopover(c.id);
                                  }}
                                >
                                  <Icon name="flag" size={13} /> Add tag
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setRowMenu(null);
                                    message(c);
                                  }}
                                >
                                  <Icon name="chat" size={13} /> Message on WhatsApp
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setRowMenu(null);
                                    run(() => setWaContactOptIn(c.id, !c.opted_in));
                                  }}
                                >
                                  <Icon name={c.opted_in ? "stopCircle" : "refresh"} size={13} /> {c.opted_in ? "Mark opted out" : "Opt back in"}
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="danger"
                                  onClick={() => {
                                    setRowMenu(null);
                                    void remove([c.id]);
                                  }}
                                >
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
              Showing {filtered.length > 500 ? `the first 500 of ${filtered.length}` : `all ${filtered.length}`} contact{filtered.length === 1 ? "" : "s"}
            </p>
          </>
        )}
      </section>

      <Modal open={manualOpen} onClose={() => setManualOpen(false)} title="Add Contact">
        <div className="field">
          <label htmlFor="wm_name">
            Name <span className="req">*</span>
          </label>
          <input id="wm_name" value={manual.name} onChange={(e) => setManual((p) => ({ ...p, name: e.target.value.slice(0, 80) }))} placeholder="e.g. Ramesh Kumar" autoFocus />
        </div>
        <div className="field">
          <label htmlFor="wm_phone">
            Mobile Number <span className="req">*</span>
          </label>
          <input id="wm_phone" type="tel" value={manual.phone} onChange={(e) => setManual((p) => ({ ...p, phone: e.target.value.slice(0, 30) }))} placeholder="+91 98765 43210" />
          <div className="hint">Include the country code. Only add people who agreed to hear from you on WhatsApp.</div>
        </div>
        {formError && <div className="wa-notice err">{formError}</div>}
        <div className="wa-form-actions end">
          <button type="button" className="btn btn-secondary" onClick={() => setManualOpen(false)} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-gold" onClick={saveManual} disabled={busy}>
            {busy ? "Saving…" : "Add Contact"}
          </button>
        </div>
      </Modal>

      <Modal open={bulkOpen} onClose={() => setBulkOpen(false)} title="Bulk Add Contacts" wide>
        {bulkResult ? (
          <>
            <div className="wa-detail-grid">
              <div>
                <small>Added</small>
                <b>{bulkResult.added ?? 0}</b>
              </div>
              <div>
                <small>Already saved</small>
                <b>{bulkResult.duplicates ?? 0}</b>
              </div>
              <div>
                <small>Invalid numbers</small>
                <b>{bulkResult.invalid ?? 0}</b>
              </div>
            </div>
            <div className="wa-form-actions end">
              <button type="button" className="btn btn-secondary" onClick={() => setBulkResult(null)}>
                Add more
              </button>
              <button type="button" className="btn btn-gold" onClick={() => setBulkOpen(false)}>
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="wa-muted">Paste one contact per line as “Name, Mobile”, or upload a CSV with Name and Mobile Number columns. Numbers already saved are skipped.</p>
            <div className="wa-toolbar-actions">
              <label className="btn btn-secondary btn-sm">
                <Icon name="upload" size={12} /> Upload CSV
                <input
                  type="file"
                  hidden
                  accept=".csv,text/csv"
                  onChange={(e) => {
                    void pickCsv(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              <button type="button" className="btn btn-secondary btn-sm" onClick={downloadSample}>
                <Icon name="download" size={12} /> Sample CSV
              </button>
            </div>
            <div className="field">
              <label htmlFor="wb_text">Contacts</label>
              <textarea id="wb_text" rows={9} value={bulkText} onChange={(e) => setBulkText(e.target.value)} placeholder={"Ramesh Kumar, +919876543210\nPriya Sharma, +971501234567"} />
              <div className="hint">{bulkText.split("\n").filter((l) => l.trim()).length} line(s). Include the country code on every number.</div>
            </div>
            <div className="field">
              <label htmlFor="wb_tags">Tags for this list (optional)</label>
              <input id="wb_tags" value={bulkTags} onChange={(e) => setBulkTags(e.target.value)} placeholder="e.g. VIP, Diwali 2026" />
              <div className="hint">Comma separated. Applied to every new contact in this list.</div>
            </div>
            {formError && <div className="wa-notice err">{formError}</div>}
            <div className="wa-form-actions end">
              <button type="button" className="btn btn-secondary" onClick={() => setBulkOpen(false)} disabled={busy}>
                Cancel
              </button>
              <button type="button" className="btn btn-gold" onClick={saveBulk} disabled={busy || !bulkText.trim()}>
                {busy ? "Adding…" : "Add Contacts"}
              </button>
            </div>
          </>
        )}
      </Modal>

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit Contact">
        <div className="field">
          <label htmlFor="we_name">
            Name <span className="req">*</span>
          </label>
          <input id="we_name" value={editForm.name} onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value.slice(0, 80) }))} />
        </div>
        <div className="field">
          <label htmlFor="we_phone">
            Mobile Number <span className="req">*</span>
          </label>
          <input id="we_phone" type="tel" value={editForm.phone} onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value.slice(0, 30) }))} />
        </div>
        {formError && <div className="wa-notice err">{formError}</div>}
        <div className="wa-form-actions end">
          <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-gold" onClick={saveEdit} disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </Modal>

      <Modal open={viewSelected} onClose={() => setViewSelected(false)} title="Selected Contacts" wide>
        <div className="wa-inline-form">
          <input value={bulkTag} onChange={(e) => setBulkTag(e.target.value.slice(0, 30))} placeholder="Tag to apply to everyone selected" list="wa-all-tags" aria-label="Tag to apply" />
          <datalist id="wa-all-tags">
            {allTags.map((t) => (
              <option key={t.tag} value={t.tag} />
            ))}
          </datalist>
          <button
            type="button"
            className="btn btn-gold"
            disabled={busy || !bulkTag.trim() || selectedPeople.length === 0}
            onClick={() => {
              setViewSelected(false);
              run(() => tagWaContacts(selectedPeople.map((c) => c.id), bulkTag));
              setBulkTag("");
            }}
          >
            Apply tag
          </button>
        </div>
        <div className="wa-table-scroll tall">
          <table className="dtable wa-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Name</th>
                <th>Number</th>
                <th>Tags</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {selectedPeople.map((c, i) => (
                <tr key={c.id}>
                  <td>{i + 1}</td>
                  <td>{c.name || "Unnamed"}</td>
                  <td>{formatPhone(c.phone)}</td>
                  <td>
                    <span className="wa-tags">
                      {c.tags.map((t) => (
                        <TagChip key={t} name={t} />
                      ))}
                    </span>
                  </td>
                  <td className="t-right">
                    <button type="button" className="icon-btn" onClick={() => toggle(c.id)} title="Remove from selection" aria-label={`Remove ${c.name || c.phone} from selection`}>
                      <Icon name="close" size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>
    </div>
  );
}
