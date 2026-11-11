"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import {
  AGREEMENT_FILL_WORDS,
  AGREEMENT_USE_FOR,
  STANDARD_AGREEMENT,
  type AgreementSectionKey,
  type AgreementTemplate,
  type AgreementTemplateSection,
  type AgreementUseFor,
} from "@brandgills/shared";
import { fillAgreementText } from "@/lib/agreement-template";
import { findContactDetails } from "@/lib/creator-privacy";
import type { AdminActionState } from "@/components/admin/ActionForm";

// Admin → Agreement Templates. Write the agreement once; every new agreement
// starts from it, and the admin decides which parts a brand may change.
// Agreements already sent keep the layout they were sent with.

const SAMPLE = { brand: "Sample Brand", creator: "Sample Creator", campaign: "Summer Launch", amount: "AED 2,000.00", deadline: "30 Nov 2026" };
const BUILT_IN: { key: AgreementSectionKey; label: string; hint: string }[] = [
  { key: "scope", label: "Scope of Work", hint: "The opening paragraph." },
  { key: "payment", label: "Payment Terms", hint: "This line is printed above the fee. With brand editing on, the brand can add its own payment terms below it." },
  { key: "usage", label: "Content Usage Rights", hint: "With brand editing on, this text is where the brand starts." },
  { key: "additional", label: "Additional Terms", hint: "The brand's own clauses. With brand editing off, your text is printed instead (empty = section left out)." },
];
const USE_LABEL = Object.fromEntries(AGREEMENT_USE_FOR.map((u) => [u.value, u.label])) as Record<AgreementUseFor, string>;
const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
let seq = 0;
const newId = (p: string) => `${p}-${Date.now().toString(36)}${(seq++).toString(36)}`;

export function AgreementTemplatesForm({ saved, action }: { saved: AgreementTemplate[]; action: (prev: AdminActionState, fd: FormData) => Promise<AdminActionState> }) {
  const [state, formAction, pending] = useActionState<AdminActionState, FormData>(action, undefined);
  const [templates, setTemplates] = useState<AgreementTemplate[]>(() => copy(saved.length ? saved : [STANDARD_AGREEMENT]));
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState<string | null>(templates[0]?.sections[0]?.id ?? null);
  const [dirty, setDirty] = useState(false);

  const t = templates[Math.min(active, templates.length - 1)];
  const change = (fn: (t: AgreementTemplate) => void) => {
    setDirty(true);
    setTemplates((all) => all.map((x, i) => (i === active ? (() => { const c = copy(x); fn(c); return c; })() : x)));
  };
  const changeSec = (id: string, patch: Partial<AgreementTemplateSection>) => change((c) => (c.sections = c.sections.map((s) => (s.id === id ? { ...s, ...patch } : s))));
  const move = (id: string, dir: -1 | 1) =>
    change((c) => {
      const i = c.sections.findIndex((s) => s.id === id);
      const j = i + dir;
      if (j < 0 || j >= c.sections.length) return;
      [c.sections[i], c.sections[j]] = [c.sections[j], c.sections[i]];
    });

  const contactIn = templates.flatMap((x) => x.sections.flatMap((s) => findContactDetails(s.text)));
  const usedTwice = AGREEMENT_USE_FOR.find((u) => templates.filter((x) => x.use_for === u.value).length > 1);
  const blocked = contactIn.length > 0 || !!usedTwice;
  const missing = BUILT_IN.filter((b) => !t.sections.some((s) => s.key === b.key));
  const fill = (s: string) => fillAgreementText(s, SAMPLE);

  return (
    <form action={formAction} className="invset" onSubmit={() => setDirty(false)}>
      <input type="hidden" name="agreements_json" value={JSON.stringify(templates)} />

      <div className="invset-countries" role="tablist" aria-label="Templates">
        {templates.map((x, i) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={i === active}
            className={`invset-cty${i === active ? " on" : ""}`}
            onClick={() => {
              setActive(i);
              setOpen(x.sections[0]?.id ?? null);
            }}
          >
            <b>{x.name}</b>
            <small>{USE_LABEL[x.use_for]}</small>
          </button>
        ))}
        {templates.length < 4 && (
          <button
            type="button"
            className="invset-cty agrset-add"
            onClick={() => {
              const free = AGREEMENT_USE_FOR.find((u) => !templates.some((x) => x.use_for === u.value))?.value ?? "paid";
              const next: AgreementTemplate = { ...copy(STANDARD_AGREEMENT), id: newId("tpl"), name: `${USE_LABEL[free]} agreement`, use_for: free };
              setTemplates((all) => [...all, next]);
              setActive(templates.length);
              setOpen(next.sections[0].id);
              setDirty(true);
            }}
          >
            <b>+ Add template</b>
            <small>For one kind of collaboration</small>
          </button>
        )}
      </div>

      <div className="invset-layout agrset-layout">
        <div className="invset-card">
          <section className="invset-sec">
            <h4>Template</h4>
            <div className="field">
              <label htmlFor="agt-name">Template name</label>
              <input id="agt-name" value={t.name} maxLength={80} onChange={(e) => change((c) => (c.name = e.target.value))} />
              <small>Only admins see this name.</small>
            </div>
            <div className="field">
              <label htmlFor="agt-use">Use this template for</label>
              <select id="agt-use" value={t.use_for} onChange={(e) => change((c) => (c.use_for = e.target.value as AgreementUseFor))}>
                {AGREEMENT_USE_FOR.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </select>
              <small>A template for paid, barter or direct invitations wins over &ldquo;All collaborations&rdquo;.</small>
            </div>
            <div className="field">
              <label htmlFor="agt-title">Agreement heading</label>
              <input id="agt-title" value={t.title} maxLength={120} onChange={(e) => change((c) => (c.title = e.target.value))} />
            </div>
          </section>

          <section className="invset-sec">
            <h4>Sections</h4>
            {t.sections.map((s, i) => {
              const isOpen = open === s.id;
              const builtIn = BUILT_IN.find((b) => b.key === s.key);
              const contact = findContactDetails(s.text)[0];
              return (
                <div key={s.id} className={`agrset-sec${isOpen ? " open" : ""}`}>
                  <button type="button" className="agrset-sec-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.id)}>
                    <span className="agrset-num">{String(i + 1).padStart(2, "0")}</span>
                    <b>{s.title || "Untitled section"}</b>
                    <span className={`agrset-tag${s.key !== "deliverables" && s.brand_edit ? " edit" : ""}`}>
                      {s.key === "deliverables" ? "Automatic" : s.brand_edit ? "Brand can edit" : "Fixed"}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="agrset-sec-body">
                      <div className="field">
                        <label htmlFor={`agt-st-${s.id}`}>Section title</label>
                        <input id={`agt-st-${s.id}`} value={s.title} maxLength={120} onChange={(e) => changeSec(s.id, { title: e.target.value })} />
                      </div>
                      {s.key === "deliverables" ? (
                        <p className="invset-none">Filled in automatically from the offer the creator accepted. Brands and admins can&apos;t type here.</p>
                      ) : (
                        <>
                          <div className="field">
                            <label htmlFor={`agt-tx-${s.id}`}>Text</label>
                            <textarea id={`agt-tx-${s.id}`} rows={s.key === "custom" ? 6 : 3} value={s.text} maxLength={6000} onChange={(e) => changeSec(s.id, { text: e.target.value })} />
                            {builtIn && <small>{builtIn.hint}</small>}
                            {contact && <small className="warn">Remove &ldquo;{contact}&rdquo;. Contact details aren&apos;t allowed in an agreement.</small>}
                          </div>
                          <label className="adm-toggle-row">
                            <input type="checkbox" checked={s.brand_edit} onChange={(e) => changeSec(s.id, { brand_edit: e.target.checked })} />
                            <div>
                              <b>Brand can edit this section</b>
                              <span>Off means every agreement keeps your exact text.</span>
                            </div>
                          </label>
                        </>
                      )}
                      <div className="agrset-sec-foot">
                        <button type="button" className="invset-link" disabled={i === 0} onClick={() => move(s.id, -1)}>
                          Move up
                        </button>
                        <button type="button" className="invset-link" disabled={i === t.sections.length - 1} onClick={() => move(s.id, 1)}>
                          Move down
                        </button>
                        {s.key !== "deliverables" && (
                          <button type="button" className="invset-link danger" onClick={() => change((c) => (c.sections = c.sections.filter((x) => x.id !== s.id)))}>
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            <div className="agrset-add-row">
              <button
                type="button"
                className="btn btn-secondary invset-add"
                disabled={t.sections.length >= 30}
                onClick={() => {
                  const id = newId("sec");
                  change((c) => c.sections.push({ id, key: "custom", title: "New section", text: "", brand_edit: false }));
                  setOpen(id);
                }}
              >
                + Add section
              </button>
              {missing.length > 0 && (
                <select
                  aria-label="Add back a standard part"
                  value=""
                  onChange={(e) => {
                    const b = STANDARD_AGREEMENT.sections.find((x) => x.key === e.target.value);
                    if (!b) return;
                    change((c) => c.sections.push({ ...b }));
                    setOpen(b.id);
                  }}
                >
                  <option value="">Add back a standard part…</option>
                  {missing.map((b) => (
                    <option key={b.key} value={b.key}>
                      {b.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </section>

          <section className="invset-sec">
            <h4>Auto-fill words</h4>
            <p className="invset-none">Type these in any section. Each agreement replaces them with the real details.</p>
            <div className="agrset-chips">
              {AGREEMENT_FILL_WORDS.map((w) => (
                <span key={w.key} className="agrset-chip" title={w.label}>
                  {`{${w.key}}`}
                </span>
              ))}
            </div>
          </section>

          <section className="invset-sec">
            <div className="field">
              <label htmlFor="agt-footer">Footer line</label>
              <input id="agt-footer" value={t.footer} maxLength={300} placeholder="e.g. Generated via BrandGills" onChange={(e) => change((c) => (c.footer = e.target.value))} />
            </div>
            {templates.length > 1 && (
              <button
                type="button"
                className="invset-link danger"
                onClick={() => {
                  setTemplates((all) => all.filter((_, i) => i !== active));
                  setActive(0);
                  setDirty(true);
                }}
              >
                Delete this template
              </button>
            )}
          </section>
        </div>

        <div className="invset-paper-scroll">
          <article className="agrset-paper" aria-label="Sample agreement">
            <div className="agrset-eyebrow">BrandGills · Creator Commerce</div>
            <h3>{t.title || STANDARD_AGREEMENT.title}</h3>
            <div className="agrset-camp">{SAMPLE.campaign}</div>
            <div className="agrset-meta">
              <div>
                <span>Parties</span>
                {SAMPLE.brand} × {SAMPLE.creator}
              </div>
              <div>
                <span>Contract value</span>
                {SAMPLE.amount}
              </div>
              <div>
                <span>Effective period</span>TBD – {SAMPLE.deadline}
              </div>
              <div>
                <span>Status</span>Draft
              </div>
            </div>
            {t.sections
              .filter((s) => s.key !== "additional" || s.brand_edit || s.text)
              .map((s, i) => (
                <section key={s.id} className="agrset-p-sec">
                  <div className="agrset-p-num">{String(i + 1).padStart(2, "0")}</div>
                  <div>
                    <h4>{s.title}</h4>
                    {s.key === "deliverables" ? (
                      <p>Reel (30 seconds, 1 reel) · Instagram story (1)</p>
                    ) : s.key === "payment" ? (
                      <p>
                        {fill(s.text)}
                        {s.brand_edit && <em> + the brand&apos;s own payment terms</em>}
                      </p>
                    ) : s.key === "additional" && s.brand_edit ? (
                      <p>
                        <em>The brand&apos;s own clauses appear here.</em>
                      </p>
                    ) : (
                      <p>{fill(s.text) || <em>The brand writes this part.</em>}</p>
                    )}
                  </div>
                </section>
              ))}
            <section className="agrset-p-sec">
              <div className="agrset-p-num">{String(t.sections.length + 1).padStart(2, "0")}</div>
              <div>
                <h4>Electronic Signatures</h4>
                <p>
                  Signed by {SAMPLE.brand} and {SAMPLE.creator} on BrandGills.
                </p>
              </div>
            </section>
            {t.footer && <div className="agrset-foot">{fill(t.footer)}</div>}
          </article>
        </div>
      </div>

      <div className="adm-form-actions">
        <div className="adm-form-status">
          {state?.error && <span className="admin-form-msg error">{state.error}</span>}
          {!state?.error && blocked && (
            <span className="admin-form-msg error">{usedTwice ? `Two templates are set for "${usedTwice.label}".` : "Remove the contact details to save."}</span>
          )}
          {!state?.error && !blocked && dirty && <span className="admin-form-msg">Unsaved changes</span>}
          {!dirty && state?.success && <span className="admin-form-msg success">{state.success}</span>}
        </div>
        <Link href="/admin/agreements" className="btn btn-secondary">
          Cancel
        </Link>
        <button type="submit" className="btn btn-gold" disabled={pending || blocked}>
          {pending ? "Saving…" : "Save templates"}
        </button>
      </div>
    </form>
  );
}
