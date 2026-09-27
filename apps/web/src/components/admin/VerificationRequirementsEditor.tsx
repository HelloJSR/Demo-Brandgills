"use client";

import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { ActionForm, type AdminActionState } from "@/components/admin/ActionForm";
import { CountrySelect } from "@/components/ui/CountrySelect";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import type { VerificationDocRequirement } from "@brandgills/shared";

type Row = VerificationDocRequirement & { uid: number };
let uid = 1;
const withUid = (list: VerificationDocRequirement[]): Row[] => list.map((r) => ({ ...r, uid: uid++ }));
const countryName = (code: string) => (code === "default" ? "All other countries" : COUNTRY_OPTIONS.find((c) => c.code === code)?.label ?? code);

/** Admin → Verifications → Document requirements: one list per country + a default list. */
export function VerificationRequirementsEditor({
  initial,
  action,
}: {
  initial: Record<string, VerificationDocRequirement[]>;
  action: (prev: AdminActionState, formData: FormData) => Promise<AdminActionState>;
}) {
  const [lists, setLists] = useState<Record<string, Row[]>>(() => Object.fromEntries(Object.entries({ default: [], ...initial }).map(([k, v]) => [k, withUid(v)])));
  const countries = Object.keys(lists).sort((a, b) => (a === "default" ? 1 : b === "default" ? -1 : countryName(a).localeCompare(countryName(b))));
  const [active, setActive] = useState(countries[0] ?? "default");
  const [adding, setAdding] = useState("");

  const rows = lists[active] ?? [];
  const setRows = (next: Row[]) => setLists((l) => ({ ...l, [active]: next }));
  const update = (id: number, patch: Partial<Row>) => setRows(rows.map((r) => (r.uid === id ? { ...r, ...patch } : r)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = rows.slice();
    [next[i], next[j]] = [next[j], next[i]];
    setRows(next);
  };
  const addCountry = (code: string) => {
    setAdding("");
    if (!code) return;
    // Start a new country from the default list so the admin only tweaks it.
    setLists((l) => (l[code] ? l : { ...l, [code]: withUid((l.default ?? []).map(({ uid: _u, ...r }) => r)) }));
    setActive(code);
  };
  const removeCountry = (code: string) => {
    if (code === "default") return;
    setLists((l) => {
      const next = { ...l };
      delete next[code];
      return next;
    });
    setActive("default");
  };

  const payload = JSON.stringify(Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.map(({ uid: _u, ...r }) => r)])));

  return (
    <ActionForm action={action} submitLabel="Save document lists" className="vr-form">
      <input type="hidden" name="payload" value={payload} />
      <div className="vr-layout">
        <aside className="vr-countries">
          <div className="vr-countries-head">Countries</div>
          {countries.map((c) => (
            <button type="button" key={c} className={`vr-country${c === active ? " active" : ""}`} onClick={() => setActive(c)}>
              <span>{countryName(c)}</span>
              <small>{(lists[c] ?? []).length} docs</small>
            </button>
          ))}
          <div className="vr-add-country">
            <CountrySelect id="vr-add" name="vr-add-country" value={adding} onChange={addCountry} placeholder="+ Add a country" />
          </div>
        </aside>

        <section className="vr-main card">
          <div className="vr-main-head">
            <div>
              <h4>{countryName(active)}</h4>
              <p>{active === "default" ? "Used for any country that doesn't have its own list." : `Shown to everyone whose country is ${countryName(active)}.`}</p>
            </div>
            {active !== "default" && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeCountry(active)}>
                <Icon name="trash" size={13} /> Remove country
              </button>
            )}
          </div>

          <div className="table-wrap">
            <table className="dtable vr-table">
              <colgroup>
                <col className="vr-c-doc" />
                <col />
                <col className="vr-c-chk" />
                <col className="vr-c-chk" />
                <col className="vr-c-act" />
              </colgroup>
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Help text</th>
                  <th>Required</th>
                  <th>Number</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-sm text-muted">
                      No documents yet — add the first one below.
                    </td>
                  </tr>
                ) : (
                  rows.map((r, i) => (
                    <tr key={r.uid}>
                      <td>
                        <input value={r.label} onChange={(e) => update(r.uid, { label: e.target.value })} placeholder="e.g. PAN Card" aria-label="Document name" />
                      </td>
                      <td>
                        <input value={r.note} onChange={(e) => update(r.uid, { note: e.target.value })} placeholder="Optional hint" aria-label="Help text" />
                      </td>
                      <td>
                        <input type="checkbox" checked={r.required} onChange={(e) => update(r.uid, { required: e.target.checked })} aria-label="Required" />
                      </td>
                      <td>
                        <input type="checkbox" checked={r.needs_number} onChange={(e) => update(r.uid, { needs_number: e.target.checked })} aria-label="Ask for the number" />
                      </td>
                      <td>
                        <div className="vr-row-actions">
                          <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">
                            <Icon name="chevronDown" size={12} className="vr-up" />
                          </button>
                          <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label="Move down">
                            <Icon name="chevronDown" size={12} />
                          </button>
                          <button type="button" onClick={() => setRows(rows.filter((x) => x.uid !== r.uid))} aria-label="Remove">
                            <Icon name="close" size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <button type="button" className="btn btn-secondary btn-sm mt-12" onClick={() => setRows([...rows, { uid: uid++, key: "", label: "", required: true, needs_number: false, note: "" }])}>
            <Icon name="plus" size={13} /> Add document
          </button>
          <p className="text-xs text-muted mt-12">
            Changes apply to new uploads right away. Documents people already uploaded stay attached to their account.
          </p>
        </section>
      </div>
    </ActionForm>
  );
}
