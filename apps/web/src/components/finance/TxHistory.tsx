"use client";

import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DatePicker } from "@/components/ui/DatePicker";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";

export interface TxRow {
  id: string;
  date: string;
  type: string;
  description: string;
  amount: number;
  direction: "credit" | "debit";
  /** Shown instead of +/-, e.g. "on hold". */
  note?: string | null;
}

const label = (t: string) => t.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/** Wallet or credit history with search, type, in/out and date filters. */
export function TxHistory({
  rows,
  kind,
  country,
  title,
  emptyTitle,
  emptyDesc,
}: {
  rows: TxRow[];
  kind: "money" | "credits";
  country: string | null;
  title: string;
  emptyTitle: string;
  emptyDesc: string;
}) {
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [direction, setDirection] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const types = Array.from(new Set(rows.map((r) => r.type))).sort();
  const query = q.trim().toLowerCase();
  const list = rows.filter(
    (r) =>
      (!query || `${r.description} ${r.type}`.toLowerCase().includes(query)) &&
      (!type || r.type === type) &&
      (!direction || r.direction === direction) &&
      (!from || r.date.slice(0, 10) >= from) &&
      (!to || r.date.slice(0, 10) <= to),
  );
  const filtered = !!(query || type || direction || from || to);
  const show = (n: number) => (kind === "money" ? fmtCurrencyLocalized(n, country) : n.toLocaleString("en-US"));
  const totalIn = list.filter((r) => r.direction === "credit" && !r.note).reduce((s, r) => s + Number(r.amount), 0);
  const totalOut = list.filter((r) => r.direction === "debit" && !r.note).reduce((s, r) => s + Number(r.amount), 0);

  return (
    <div className="card">
      <div className="card-header">
        <h3>{title}</h3>
        {rows.length > 0 && (
          <span className="text-sm text-muted">
            In {show(totalIn)} · Out {show(totalOut)}
          </span>
        )}
      </div>
      {rows.length > 0 && (
        <div className="tx-filters">
          <label className="tx-search">
            <Icon name="search" size={14} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search description" aria-label="Search" />
          </label>
          <div className="tx-filter">
            <CustomSelect ariaLabel="Type" value={type} onChange={setType} options={[{ value: "", label: "All types" }, ...types.map((t) => ({ value: t, label: label(t) }))]} />
          </div>
          <div className="tx-filter">
            <CustomSelect ariaLabel="In or out" value={direction} onChange={setDirection} options={[{ value: "", label: "In & out" }, { value: "credit", label: "Money in" }, { value: "debit", label: "Money out" }].map((o) => (kind === "credits" ? { ...o, label: o.label.replace("Money", "Credits") } : o))} />
          </div>
          <div className="tx-filter tx-date">
            <DatePicker name={`${kind}_from`} value={from} onChange={setFrom} max={to || undefined} placeholder="From" />
          </div>
          <div className="tx-filter tx-date">
            <DatePicker name={`${kind}_to`} value={to} onChange={setTo} min={from || undefined} placeholder="To" />
          </div>
          {filtered && (
            <button
              type="button"
              className="fx-clear"
              onClick={() => {
                setQ("");
                setType("");
                setDirection("");
                setFrom("");
                setTo("");
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      )}
      {list.length === 0 ? (
        <div className="tx-empty">
          <b>{filtered ? "Nothing matches these filters" : emptyTitle}</b>
          <span>{filtered ? "Try another search or clear the filters." : emptyDesc}</span>
        </div>
      ) : (
        <div className="tx-wrap">
          <table className="dtable">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Description</th>
                <th className="num">{kind === "money" ? "Amount" : "Credits"}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  <td>{fmtDate(r.date)}</td>
                  <td>{label(r.type)}</td>
                  <td>{r.description}</td>
                  <td className="num">
                    {r.note ? (
                      <span style={{ color: "var(--color-warning)" }}>
                        {show(Number(r.amount))} <small>{r.note}</small>
                      </span>
                    ) : (
                      <span style={{ color: r.direction === "credit" ? "var(--color-success)" : "var(--color-danger)" }}>
                        {r.direction === "credit" ? "+" : "-"}
                        {show(Number(r.amount))}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
