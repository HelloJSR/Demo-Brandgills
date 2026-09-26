"use client";

import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { fmtDateTime } from "@/lib/format";
import { fmtCurrencyLocalized } from "@/lib/currency";
import type { AgreementVersion } from "@/lib/agreement-data";

const FIELDS: { key: keyof AgreementVersion; label: string }[] = [
  { key: "amount", label: "Amount" },
  { key: "scopeOfWork", label: "Scope of work" },
  { key: "deliverablesText", label: "Deliverables" },
  { key: "paymentTerms", label: "Payment terms" },
  { key: "usageRights", label: "Usage rights" },
  { key: "additionalTerms", label: "Additional terms" },
];

function changedFields(v: AgreementVersion, prev: AgreementVersion | undefined) {
  if (!prev) return [];
  return FIELDS.filter((f) => (v[f.key] ?? "") !== (prev[f.key] ?? "")).map((f) => f.label);
}

/** Agreement page sidebar: every version the brand sent, what changed, and the full terms of each. */
export function AgreementVersions({ versions, country }: { versions: AgreementVersion[]; country: string | null }) {
  const [open, setOpen] = useState<number | null>(null);
  if (versions.length === 0) return null;
  const latest = versions[versions.length - 1].version;

  return (
    <div className="card">
      <div className="card-header">
        <h3>Version history</h3>
        <span className="badge">{versions.length}</span>
      </div>
      <div className="agv-list">
        {[...versions].reverse().map((v) => {
          const prev = versions.find((p) => p.version === v.version - 1);
          const changes = changedFields(v, prev);
          const isOpen = open === v.version;
          return (
            <div className={`agv-item${isOpen ? " open" : ""}`} key={v.version}>
              <button type="button" className="agv-head" onClick={() => setOpen(isOpen ? null : v.version)} aria-expanded={isOpen}>
                <span className="agv-no">v{v.version}</span>
                <span className="agv-meta">
                  <b>
                    {v.version === 1 ? "First sent" : "Revised & resent"}
                    {v.version === latest && <em>Current</em>}
                  </b>
                  <small>{fmtDateTime(v.createdAt)}</small>
                </span>
                <Icon name="chevronDown" size={13} />
              </button>
              {changes.length > 0 && (
                <div className="agv-changes">
                  {changes.map((c) => (
                    <span key={c}>{c}</span>
                  ))}
                </div>
              )}
              {v.version > 1 && changes.length === 0 && <div className="agv-changes muted">No term changes</div>}
              {isOpen && (
                <dl className="agv-terms">
                  <dt>Amount</dt>
                  <dd className={prev && prev.amount !== v.amount ? "changed" : ""}>
                    {fmtCurrencyLocalized(v.amount, country)}
                    {prev && prev.amount !== v.amount && <s>{fmtCurrencyLocalized(prev.amount, country)}</s>}
                  </dd>
                  {FIELDS.slice(1).map((f) => {
                    const val = v[f.key] as string | null;
                    if (!val) return null;
                    const changed = prev ? (prev[f.key] ?? "") !== val : false;
                    return (
                      <div key={f.key}>
                        <dt>{f.label}</dt>
                        <dd className={changed ? "changed" : ""}>{val}</dd>
                      </div>
                    );
                  })}
                </dl>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
