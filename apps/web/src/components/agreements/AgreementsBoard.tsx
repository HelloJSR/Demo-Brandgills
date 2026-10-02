"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DeadlineCountdown } from "@/components/campaigns/DeadlineCountdown";
import { fmtCurrencyLocalized } from "@/lib/currency";
import { fmtDate, truncateWords } from "@/lib/format";
import type { AgreementRow, AgreementDisplayStatus } from "@/lib/agreement-data";

// Agreements (Creator + Brand): the shared discover bar, contract cards with
// signature progress, grid or list.

const STATUS_LABEL: Record<AgreementDisplayStatus, string> = {
  draft: "Draft",
  awaiting_signature: "Awaiting signature",
  active: "Active",
  completed: "Completed",
  rejected: "Rejected",
  cancelled: "Cancelled",
};
const STATUS_TONE: Record<AgreementDisplayStatus, string> = {
  draft: "muted",
  awaiting_signature: "active",
  active: "info",
  completed: "done",
  rejected: "muted",
  cancelled: "muted",
};

type Tab = "all" | "mine" | AgreementDisplayStatus;
const SORT_OPTIONS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "amount_high", label: "Highest amount" },
  { value: "deadline", label: "Deadline soonest" },
];

export function AgreementsBoard({ agreements, country, basePath, partyLabel }: { agreements: AgreementRow[]; country: string | null; basePath: string; partyLabel: string }) {
  const viewerIsCreator = partyLabel === "Brand";
  const [tab, setTab] = useState<Tab>("all");
  const [sort, setSort] = useState("newest");
  const [q, setQ] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");

  const mySignaturePending = (a: AgreementRow) => a.displayStatus === "awaiting_signature" && !(viewerIsCreator ? a.signedCreatorAt : a.signedBrandAt);
  const query = q.trim().toLowerCase();
  const searched = agreements.filter((a) => !query || `${a.otherPartyName} ${a.campaignTitle ?? ""} ${a.contractId}`.toLowerCase().includes(query));
  const matches = (a: AgreementRow, t: Tab) => (t === "all" ? true : t === "mine" ? mySignaturePending(a) : a.displayStatus === t);
  const tabs: { key: Tab; label: string }[] = [
    { key: "all", label: "All" },
    { key: "mine", label: "Needs your signature" },
    { key: "active", label: "Active" },
    { key: "awaiting_signature", label: "Awaiting signature" },
    { key: "completed", label: "Completed" },
    { key: "draft", label: "Draft" },
    { key: "cancelled", label: "Cancelled" },
    { key: "rejected", label: "Rejected" },
  ];
  const list = searched
    .filter((a) => matches(a, tab))
    .sort((a, b) => {
      if (sort === "amount_high") return Number(b.amount ?? 0) - Number(a.amount ?? 0);
      if (sort === "deadline") return (a.deadline ? new Date(a.deadline).getTime() : Infinity) - (b.deadline ? new Date(b.deadline).getTime() : Infinity);
      if (sort === "oldest") return a.createdAt < b.createdAt ? -1 : 1;
      return a.createdAt < b.createdAt ? 1 : -1;
    });

  const Signatures = ({ a }: { a: AgreementRow }) => (
    <div className="ag-sigs">
      <span className={a.signedBrandAt ? "signed" : ""}>
        <Icon name={a.signedBrandAt ? "checkCircle" : "clock"} size={12} /> Brand
      </span>
      <i className={a.signedBrandAt && a.signedCreatorAt ? "done" : ""} />
      <span className={a.signedCreatorAt ? "signed" : ""}>
        <Icon name={a.signedCreatorAt ? "checkCircle" : "clock"} size={12} /> Creator
      </span>
    </div>
  );
  const Action = ({ a }: { a: AgreementRow }) =>
    mySignaturePending(a) ? (
      <Link href={`${basePath}/${a.id}`} className="btn btn-gold btn-sm">
        <Icon name="pen" size={13} /> Sign now
      </Link>
    ) : (
      <Link href={`${basePath}/${a.id}`} className="btn btn-secondary btn-sm">
        View contract
      </Link>
    );
  const Due = ({ a }: { a: AgreementRow }) =>
    !a.deadline ? (
      <b>TBD</b>
    ) : a.displayStatus === "active" || a.displayStatus === "awaiting_signature" ? (
      <b title={fmtDate(a.deadline)}>
        <DeadlineCountdown to={a.deadline} compact label="left" endedLabel="Past due" />
      </b>
    ) : (
      <b>{fmtDate(a.deadline)}</b>
    );

  return (
    <div className="fx">
      <div className="fx-bar">
        <div className="fx-bar-row">
          <label className="fx-search">
            <Icon name="search" size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search by ${partyLabel.toLowerCase()}, collaboration or contract no…`} aria-label="Search agreements" />
            {q && (
              <button type="button" onClick={() => setQ("")} aria-label="Clear search">
                <Icon name="close" size={12} />
              </button>
            )}
          </label>
          <div className="fx-sort">
            <Icon name="filter" size={13} />
            <CustomSelect ariaLabel="Sort" value={sort} onChange={setSort} options={SORT_OPTIONS} />
          </div>
          <div className="fx-view" role="group" aria-label="View">
            <button type="button" className={view === "grid" ? "active" : ""} onClick={() => setView("grid")} aria-label="Grid view">
              <Icon name="grid" size={15} />
            </button>
            <button type="button" className={view === "list" ? "active" : ""} onClick={() => setView("list")} aria-label="List view">
              <Icon name="list" size={15} />
            </button>
          </div>
        </div>
        <div className="fx-bar-row wrap">
          <div className="fx-tabs" role="tablist">
            {tabs.map((t) => {
              const n = searched.filter((a) => matches(a, t.key)).length;
              if (t.key !== "all" && n === 0 && tab !== t.key) return null;
              return (
                <button type="button" role="tab" aria-selected={tab === t.key} key={t.key} className={tab === t.key ? "active" : ""} onClick={() => setTab(t.key)}>
                  {t.label} <span className={t.key === "mine" && n > 0 && tab !== t.key ? "hot" : ""}>{n}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="fx-empty">
          <span className="fx-empty-ic">
            <Icon name="agreement" size={24} />
          </span>
          <b>{query ? "No matches" : "No agreements here"}</b>
          <p>{query ? "Try another search." : "Agreements appear here once a negotiation is accepted."}</p>
        </div>
      ) : view === "grid" ? (
        <div className="fx-grid">
          {list.map((a) => (
            <article className={`fx-card ag-card${mySignaturePending(a) ? " highlight" : ""}`} key={a.id}>
              <div className="fx-body">
                <div className="ag-top">
                  <span className="ag-no">
                    <Icon name="agreement" size={12} /> {a.contractId}
                  </span>
                  <span className={`fx-status ${STATUS_TONE[a.displayStatus]}`}>{STATUS_LABEL[a.displayStatus]}</span>
                </div>
                <div className="ag-party">
                  <span className="ag-av" style={a.otherPartyAvatarUrl ? { backgroundImage: `url('${a.otherPartyAvatarUrl}')` } : undefined}>
                    {!a.otherPartyAvatarUrl && <Icon name="creators" size={16} />}
                  </span>
                  <span>
                    <b>{a.otherPartyName}</b>
                    <small>{a.otherPartyCategory || partyLabel}</small>
                  </span>
                </div>
                <h3 className="fx-title">
                  <Link href={`${basePath}/${a.id}`}>{a.campaignTitle || "Direct collaboration"}</Link>
                </h3>
                <p className="ag-deliv">{a.deliverablesText ? truncateWords(a.deliverablesText.split("\n\n")[0], 18) : "Deliverables not finalised yet"}</p>
                <div className="fx-money">
                  <div>
                    <small>Amount</small>
                    <b className="gold">{fmtCurrencyLocalized(a.amount, country)}</b>
                  </div>
                  <div>
                    <small>Deadline</small>
                    <Due a={a} />
                  </div>
                </div>
                <Signatures a={a} />
                <div className="fx-actions">
                  <Action a={a} />
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="fx-list">
          {list.map((a) => (
            <article className="fx-row ag-row" key={a.id}>
              <span className="fx-thumb ag-av lg" style={a.otherPartyAvatarUrl ? { backgroundImage: `url('${a.otherPartyAvatarUrl}')` } : undefined}>
                {!a.otherPartyAvatarUrl && <Icon name="creators" size={16} />}
              </span>
              <div className="fx-row-main">
                <div className="fx-row-top">
                  <span className={`fx-status ${STATUS_TONE[a.displayStatus]}`}>{STATUS_LABEL[a.displayStatus]}</span>
                  <span className="fx-row-brand">{a.otherPartyName}</span>
                  <span className="fx-row-cat">{a.contractId}</span>
                </div>
                <Link href={`${basePath}/${a.id}`} className="fx-row-title">
                  {a.campaignTitle || "Direct collaboration"}
                </Link>
                <Signatures a={a} />
              </div>
              <div className="fx-row-stat">
                <small>Amount</small>
                <b className="gold">{fmtCurrencyLocalized(a.amount, country)}</b>
              </div>
              <div className="fx-row-stat">
                <small>Deadline</small>
                <Due a={a} />
              </div>
              <div className="fx-row-stat">
                <small>Created</small>
                <b>{fmtDate(a.createdAt)}</b>
              </div>
              <div className="fx-actions">
                <Action a={a} />
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
