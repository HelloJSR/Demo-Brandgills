"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DatePicker } from "@/components/ui/DatePicker";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate } from "@/lib/format";
import type { EarningRow } from "@/lib/creator-earnings";

const TONE: Record<EarningRow["status"], string> = { "In escrow": "warn", "Paid to wallet": "ok", "Barter reward": "info" };

/** My Earnings: every payment and barter reward, with search, status, type and date filters. */
export function EarningsTable({ rows, country }: { rows: EarningRow[]; country: string | null }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const query = q.trim().toLowerCase();
  const list = rows.filter(
    (r) =>
      (!query || `${r.brandName} ${r.title}`.toLowerCase().includes(query)) &&
      (!status || r.status === status) &&
      (!type || r.type === type) &&
      (!from || r.date.slice(0, 10) >= from) &&
      (!to || r.date.slice(0, 10) <= to),
  );
  const filtered = !!(query || status || type || from || to);

  return (
    <div className="card">
      <div className="card-header">
        <h3>Earnings</h3>
        <span className="text-sm text-muted">{list.length} of {rows.length}</span>
      </div>
      {rows.length > 0 && (
        <div className="tx-filters">
          <label className="tx-search">
            <Icon name="search" size={14} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search brand or campaign" aria-label="Search" />
          </label>
          <div className="tx-filter">
            <CustomSelect ariaLabel="Status" value={status} onChange={setStatus} options={[{ value: "", label: "Any status" }, { value: "In escrow", label: "In escrow" }, { value: "Paid to wallet", label: "Paid to wallet" }, { value: "Barter reward", label: "Barter reward" }]} />
          </div>
          <div className="tx-filter">
            <CustomSelect ariaLabel="Type" value={type} onChange={setType} options={[{ value: "", label: "Paid & Barter" }, { value: "Paid", label: "Paid" }, { value: "Barter", label: "Barter" }]} />
          </div>
          <div className="tx-filter tx-date">
            <DatePicker name="earn_from" value={from} onChange={setFrom} max={to || undefined} placeholder="From" />
          </div>
          <div className="tx-filter tx-date">
            <DatePicker name="earn_to" value={to} onChange={setTo} min={from || undefined} placeholder="To" />
          </div>
          {filtered && (
            <button
              type="button"
              className="fx-clear"
              onClick={() => {
                setQ("");
                setStatus("");
                setType("");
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
          <b>{filtered ? "Nothing matches these filters" : "No earnings yet"}</b>
          <span>{filtered ? "Try another search or clear the filters." : "Money held for you and payouts from your collaborations will show up here."}</span>
        </div>
      ) : (
        <div className="tx-wrap">
          <table className="dtable">
            <thead>
              <tr>
                <th>Date</th>
                <th>Brand</th>
                <th>Collaboration</th>
                <th>Type</th>
                <th className="num">Amount</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  <td>{fmtDate(r.date)}</td>
                  <td>{r.brandName}</td>
                  <td>{r.collaborationId ? <Link href={`/creator/collaborations/${r.collaborationId}`}>{r.title}</Link> : r.title}</td>
                  <td>
                    <span className={`fin-pill ${r.type === "Paid" ? "info" : "warn"}`}>{r.type}</span>
                  </td>
                  <td className="num">{r.type === "Barter" ? r.reward : fmtCurrencyLocalized(r.amount, country)}</td>
                  <td>
                    <span className={`fin-pill ${TONE[r.status]}`}>{r.status}</span>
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
