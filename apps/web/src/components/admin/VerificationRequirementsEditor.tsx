"use client";

import { useActionState, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { CountrySelect } from "@/components/ui/CountrySelect";
import type { AdminActionState } from "@/components/admin/ActionForm";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import type { VerificationAudience, VerificationDocRequirement } from "@brandgills/shared";

type Row = VerificationDocRequirement & { uid: number; editing?: boolean };
let uid = 1;
const withUid = (list: VerificationDocRequirement[]): Row[] => list.map((r) => ({ ...r, uid: uid++ }));
const strip = ({ uid: _u, editing: _e, ...r }: Row): VerificationDocRequirement => r;
const countryName = (code: string) => (code === "default" ? "All Other Countries" : COUNTRY_OPTIONS.find((c) => c.code === code)?.label ?? code);

const USER_TYPES: { audience: VerificationAudience; label: string; tabLabel: string; path: string; noun: string }[] = [
  { audience: "creator", label: "Creator", tabLabel: "Creators", path: "/admin/verifications/requirements/creators", noun: "creator" },
  { audience: "brand", label: "Brand / Agency", tabLabel: "Brands & Agencies", path: "/admin/verifications/requirements/brands", noun: "brand" },
];

/** A country flag from flagcdn; falls back to the two-letter code if it can't load. */
function Flag({ code, size = 28 }: { code: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (code === "default") {
    return (
      <span className="dr-flag dr-flag-default" style={{ width: size, height: size }}>
        <Icon name="globe" size={Math.round(size * 0.6)} />
      </span>
    );
  }
  if (failed) {
    return (
      <span className="dr-flag dr-flag-code" style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}>
        {code}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="dr-flag" width={size} height={size} style={{ width: size, height: size }} src={`https://flagcdn.com/w80/${code.toLowerCase()}.png`} alt="" onError={() => setFailed(true)} />
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`dr-switch${on ? " on" : ""}`} onClick={() => onChange(!on)}>
      <span />
    </button>
  );
}

/** Admin → Verifications → Document requirements: one list per country plus a default list. */
export function VerificationRequirementsEditor({
  audience,
  initial,
  action,
}: {
  audience: VerificationAudience;
  initial: Record<string, VerificationDocRequirement[]>;
  action: (prev: AdminActionState, formData: FormData) => Promise<AdminActionState>;
}) {
  const router = useRouter();
  const [confirm, confirmDialog] = useConfirm();
  const [state, formAction, pending] = useActionState<AdminActionState, FormData>(action, undefined);
  const [lists, setLists] = useState<Record<string, Row[]>>(() => Object.fromEntries(Object.entries({ default: [], ...initial }).map(([k, v]) => [k, withUid(v)])));
  const countries = useMemo(
    () => Object.keys(lists).sort((a, b) => (a === "default" ? 1 : b === "default" ? -1 : countryName(a).localeCompare(countryName(b)))),
    [lists],
  );
  const [active, setActive] = useState(() => countries[0] ?? "default");
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [newCountry, setNewCountry] = useState("");
  const [preview, setPreview] = useState(false);
  const dragFrom = useRef<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  const me = USER_TYPES.find((t) => t.audience === audience)!;
  const rows = lists[active] ?? [];
  const setRows = (next: Row[]) => setLists((l) => ({ ...l, [active]: next }));
  const update = (id: number, patch: Partial<Row>) => setRows(rows.map((r) => (r.uid === id ? { ...r, ...patch } : r)));

  const payload = JSON.stringify(Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.map(strip)])));
  const initialPayload = useMemo(() => JSON.stringify(Object.fromEntries(Object.entries({ default: [], ...initial }).map(([k, v]) => [k, v]))), [initial]);
  // "Unsaved" means different from what was loaded — or, after a successful save, from what was saved.
  const submitted = useRef(initialPayload);
  const dirty = payload !== (state?.success ? submitted.current : initialPayload);

  const required = rows.filter((r) => r.required).length;
  const needsNumber = rows.filter((r) => r.needs_number).length;
  const visibleCountries = countries.filter((c) => countryName(c).toLowerCase().includes(search.trim().toLowerCase()) || c.toLowerCase() === search.trim().toLowerCase());

  function addCountry(code: string) {
    if (!code) return;
    // A new country starts from the default list, so the admin only tweaks it.
    setLists((l) => (l[code] ? l : { ...l, [code]: withUid((l.default ?? []).map(strip)) }));
    setActive(code);
    setAdding(false);
    setNewCountry("");
  }
  async function removeCountry(code: string) {
    if (code === "default") return;
    const ok = await confirm({ message: `Remove ${countryName(code)}? Its people will use the "All Other Countries" list instead.`, confirmLabel: "Remove", tone: "danger" });
    if (!ok) return;
    setLists((l) => {
      const next = { ...l };
      delete next[code];
      return next;
    });
    setActive("default");
  }
  async function switchType(path: string) {
    if (path === me.path) return;
    if (dirty) {
      const ok = await confirm({ message: "You have unsaved changes. Switch user type and discard them?", confirmLabel: "Discard and switch", tone: "danger" });
      if (!ok) return;
    }
    router.push(path);
  }
  function drop(to: number) {
    const from = dragFrom.current;
    dragFrom.current = null;
    setDragOver(null);
    if (from == null || from === to) return;
    const next = rows.slice();
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setRows(next);
  }

  const existing = new Set(countries);

  return (
    <form
      action={(fd) => {
        submitted.current = payload;
        return formAction(fd);
      }}
      className="dr"
    >
      <input type="hidden" name="payload" value={payload} />
      {confirmDialog}

      <div className="dr-tabs">
        <div className="dr-tab-list" role="tablist">
          {USER_TYPES.map((t) => (
            <button type="button" role="tab" key={t.audience} aria-selected={t.audience === audience} className={t.audience === audience ? "active" : ""} onClick={() => switchType(t.path)}>
              <Icon name={t.audience === "brand" ? "building" : "creators"} size={15} /> {t.tabLabel}
            </button>
          ))}
        </div>
        <button type="button" className="dr-add-country" onClick={() => setAdding(true)}>
          <Icon name="plus" size={14} /> Add Country
        </button>
      </div>

      <>
        <div className="dr-layout">
          <aside className="dr-side">
            <label className="dr-search">
              <Icon name="search" size={14} />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search countries…" aria-label="Search countries" />
            </label>
            <div className="dr-country-list">
              {visibleCountries.filter((c) => c !== "default").map((c) => (
                <button type="button" key={c} className={`dr-country${c === active ? " active" : ""}`} onClick={() => setActive(c)}>
                  <Flag code={c} />
                  <span className="dr-country-text">
                    <b>{countryName(c)}</b>
                    <small>
                      {c} · {(lists[c] ?? []).length} documents
                    </small>
                  </span>
                  <Icon name="chevronRight" size={13} />
                </button>
              ))}
              {visibleCountries.length === 0 && <div className="dr-empty-search">No country matches.</div>}
            </div>
            {(!search.trim() || "all other countries default".includes(search.trim().toLowerCase())) && (
              <button type="button" className={`dr-country dr-default${active === "default" ? " active" : ""}`} onClick={() => setActive("default")}>
                <Flag code="default" />
                <span className="dr-country-text">
                  <b>All Other Countries</b>
                  <small>Default template · {(lists.default ?? []).length} documents</small>
                </span>
                <Icon name="chevronRight" size={13} />
              </button>
            )}
          </aside>

          <section className="dr-main">
            <div className="dr-head">
              <Flag code={active} size={44} />
              <div className="dr-head-text">
                <h3>{countryName(active)}</h3>
                <p>{active === "default" ? "Used for any country that doesn't have its own list." : `Manage document requirements for ${countryName(active)}`}</p>
              </div>
              <div className="dr-head-tools">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreview(true)}>
                  <Icon name="eye" size={14} /> View as User
                </button>
                {active !== "default" && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeCountry(active)}>
                    <Icon name="trash" size={13} /> Remove
                  </button>
                )}
              </div>
            </div>

            <div className="dr-kpis">
              <div className="dr-kpi tone-gold">
                <span>
                  <Icon name="agreement" size={18} />
                </span>
                <b>{rows.length}</b>
                <small>Total Documents</small>
              </div>
              <div className="dr-kpi tone-green">
                <span>
                  <Icon name="checkCircle" size={18} />
                </span>
                <b>{required}</b>
                <small>Required</small>
              </div>
              <div className="dr-kpi tone-violet">
                <span>
                  <Icon name="shield" size={18} />
                </span>
                <b>{rows.length - required}</b>
                <small>Optional</small>
              </div>
              <div className="dr-kpi tone-blue">
                <span>
                  <Icon name="list" size={18} />
                </span>
                <b>{needsNumber}</b>
                <small>Require Document Number</small>
              </div>
            </div>

            <div className="dr-table" role="table" aria-label="Documents">
              <div className="dr-row dr-row-head" role="row">
                <span />
                <span>#</span>
                <span>Document name</span>
                <span>Help text</span>
                <span>Required</span>
                <span>Require number</span>
                <span className="dr-actions-h">Actions</span>
              </div>
              {rows.length === 0 && <div className="dr-empty">No documents yet — add the first one below.</div>}
              {rows.map((r, i) => (
                <div
                  key={r.uid}
                  role="row"
                  className={`dr-row${dragOver === i ? " drag-over" : ""}`}
                  draggable
                  onDragStart={() => (dragFrom.current = i)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(i);
                  }}
                  onDragLeave={() => setDragOver((d) => (d === i ? null : d))}
                  onDrop={() => drop(i)}
                  onDragEnd={() => setDragOver(null)}
                >
                  <span className="dr-grip" title="Drag to reorder" aria-hidden>
                    <Icon name="menu" size={15} />
                  </span>
                  <span className="dr-num">{i + 1}</span>
                  <span className="dr-name">
                    <span className="dr-doc-ic">
                      <Icon name="agreement" size={16} />
                    </span>
                    {r.editing ? <input value={r.label} autoFocus onChange={(e) => update(r.uid, { label: e.target.value })} placeholder="e.g. PAN Card" aria-label="Document name" /> : <b>{r.label || "Untitled document"}</b>}
                  </span>
                  <span className="dr-help">
                    {r.editing ? <input value={r.note} onChange={(e) => update(r.uid, { note: e.target.value })} placeholder="Optional hint for the user" aria-label="Help text" /> : r.note || <em>No help text</em>}
                  </span>
                  <span>
                    <Switch on={r.required} onChange={(v) => update(r.uid, { required: v })} label={`${r.label || "Document"} required`} />
                  </span>
                  <span>
                    <Switch on={r.needs_number} onChange={(v) => update(r.uid, { needs_number: v })} label={`${r.label || "Document"} needs a number`} />
                  </span>
                  <span className="dr-actions">
                    <button type="button" className={`dr-act${r.editing ? " on" : ""}`} onClick={() => update(r.uid, { editing: !r.editing })} aria-label={r.editing ? "Done editing" : "Edit"} title={r.editing ? "Done" : "Edit"}>
                      <Icon name={r.editing ? "check" : "pen"} size={14} />
                    </button>
                    <button type="button" className="dr-act danger" onClick={() => setRows(rows.filter((x) => x.uid !== r.uid))} aria-label="Remove" title="Remove">
                      <Icon name="trash" size={14} />
                    </button>
                  </span>
                </div>
              ))}
            </div>

            <button type="button" className="dr-add-doc" onClick={() => setRows([...rows, { uid: uid++, key: "", label: "", required: true, needs_number: false, note: "", editing: true }])}>
              <Icon name="plus" size={14} /> Add Document
            </button>
          </section>
        </div>
      </>

      <div className="dr-footer">
        <p>
          <Icon name="info" size={14} /> Changes apply to new uploads only. Documents people already uploaded stay attached to their account.
        </p>
        <div className="dr-save">
          {state?.error && <span className="admin-form-msg error">{state.error}</span>}
          {state?.success && !dirty && <span className="admin-form-msg success">{state.success}</span>}
          {dirty && <span className="dr-unsaved">Unsaved changes</span>}
          <button type="submit" className="dr-save-btn" disabled={pending}>
            <Icon name="lock" size={14} /> {pending ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </div>

      <Modal open={adding} onClose={() => setAdding(false)} title="Add a country">
        <p className="text-sm text-muted mb-12">The new country starts with a copy of the &quot;All Other Countries&quot; list. You can change it afterwards.</p>
        <CountrySelect id="dr-add-country" name="dr-add-country" value={newCountry} onChange={(c) => (existing.has(c) ? setActive(c) : setNewCountry(c))} placeholder="Choose a country" />
        {newCountry && existing.has(newCountry) && <p className="text-xs text-muted mt-8">That country already has a list.</p>}
        <div className="dr-modal-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAdding(false)}>
            Cancel
          </button>
          <button type="button" className="btn btn-gold btn-sm" disabled={!newCountry || existing.has(newCountry)} onClick={() => addCountry(newCountry)}>
            Add country
          </button>
        </div>
      </Modal>

      <Modal open={preview} onClose={() => setPreview(false)} title={`What a ${me.noun} in ${countryName(active)} sees`}>
        <p className="text-sm text-muted mb-12">This is the list shown on their upload screen, in this order.</p>
        {rows.length === 0 ? (
          <p className="text-sm text-muted">No documents are required.</p>
        ) : (
          <ul className="dr-preview">
            {rows.map((r) => (
              <li key={r.uid}>
                <div className="dr-preview-top">
                  <b>{r.label || "Untitled document"}</b>
                  <span className={`dr-pill${r.required ? " req" : ""}`}>{r.required ? "Required" : "Optional"}</span>
                </div>
                {r.note && <small>{r.note}</small>}
                {r.needs_number && <div className="dr-preview-field">Document number</div>}
                <div className="dr-preview-upload">
                  <Icon name="upload" size={14} /> Upload file
                </div>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </form>
  );
}
