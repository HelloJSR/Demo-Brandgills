"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icons/Icon";
import { DATE_RANGES } from "@/lib/date-range";
import { COUNTRY_OPTIONS } from "@/lib/currency";
import { STATES_BY_COUNTRY, citiesOf } from "@/lib/geo-regions";
import { ADMIN_CURRENCY_CODE } from "@/lib/format";
import { DATASETS, EMPTY_FILTERS, datasetByKey, describeFilters, filtersToParams, formatCell, type ExportFilters } from "@/lib/admin/exports/meta";
import { previewExport, type PreviewResult } from "@/app/admin/exports/actions";

// Admin → Data Export. Pick a list, narrow it down (period, country, place,
// status and more), see how many records match, and download them as CSV or PDF.

const PDF_ROWS = 1500;

export function ExportCenter() {
  const [key, setKey] = useState(DATASETS[0].key);
  const meta = datasetByKey(key) ?? DATASETS[0];
  const [filters, setFilters] = useState<ExportFilters>(EMPTY_FILTERS);
  /** The filters and columns the preview on screen (and so the download) was made with. */
  const [applied, setApplied] = useState<{ key: string; filters: ExportFilters; columns: string[] }>({ key: DATASETS[0].key, filters: EMPTY_FILTERS, columns: [] });
  const [columns, setColumns] = useState<string[]>(() => DATASETS[0].columns.filter((c) => !c.off).map((c) => c.key));
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [busy, startBusy] = useTransition();
  const first = useRef(true);

  const set = <K extends keyof ExportFilters>(k: K, v: ExportFilters[K]) => setFilters((f) => ({ ...f, [k]: v }));

  function run(nextKey: string, nextFilters: ExportFilters, nextColumns: string[]) {
    setApplied({ key: nextKey, filters: nextFilters, columns: nextColumns });
    startBusy(async () => {
      setPreview(await previewExport(nextKey, { ...nextFilters } as unknown as Record<string, string>, nextColumns));
    });
  }

  // The first look at the first list.
  useEffect(() => {
    if (!first.current) return;
    first.current = false;
    run(DATASETS[0].key, EMPTY_FILTERS, DATASETS[0].columns.filter((c) => !c.off).map((c) => c.key));
  }, []);

  function pick(next: string) {
    if (next === key) return;
    const m = datasetByKey(next)!;
    // Period and place carry over; the filters that only fit one list start again.
    const f: ExportFilters = { ...filters, status: "", accountType: "", search: "", min: "", max: "" };
    const cols = m.columns.filter((c) => !c.off).map((c) => c.key);
    setKey(next);
    setFilters(f);
    setColumns(cols);
    run(next, f, cols);
  }

  const toggleColumn = (k: string) => setColumns((cols) => (cols.includes(k) ? (cols.length > 1 ? cols.filter((c) => c !== k) : cols) : meta.columns.filter((c) => c.key === k || cols.includes(c.key)).map((c) => c.key)));

  const dirty = JSON.stringify([key, filters, columns]) !== JSON.stringify([applied.key, applied.filters, applied.columns]);
  const states = filters.country ? (STATES_BY_COUNTRY[filters.country] ?? []) : [];
  const cities = filters.country && filters.state ? citiesOf(filters.country, filters.state) : [];
  const summary = describeFilters(applied.filters, datasetByKey(applied.key) ?? meta);

  const params = filtersToParams(applied.filters);
  params.set("dataset", applied.key);
  params.set("columns", applied.columns.join(","));
  const href = (format: "csv" | "pdf") => `/api/admin/export?${new URLSearchParams([...params.entries(), ["format", format]]).toString()}`;
  const ok = preview?.ok ? preview : null;
  const canDownload = !!ok && ok.total > 0 && !dirty && !busy;

  return (
    <div className="xc">
      <header className="xc-head">
        <div>
          <h2>Data Export</h2>
          <p>Download any list as a CSV (opens in Excel and Google Sheets) or a PDF report. Filter it first, so the file has only what you need.</p>
        </div>
      </header>

      <section aria-label="What to export">
        <div className="xc-sets">
          {DATASETS.map((d) => (
            <button type="button" key={d.key} className={`xc-set${d.key === key ? " on" : ""}`} onClick={() => pick(d.key)} aria-pressed={d.key === key}>
              <span className="xc-set-ic">
                <Icon name={d.icon} size={17} />
              </span>
              <b>{d.label}</b>
              <small>{d.description}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="xc-panel" aria-label="Filters">
        <div className="xc-panel-head">
          <b>
            <Icon name="filter" size={14} /> Filters
          </b>
          <button type="button" className="xc-link" onClick={() => setFilters({ ...EMPTY_FILTERS })}>
            Clear all
          </button>
        </div>
        <div className="xc-fields">
          <label>
            {meta.dateLabel} date
            <select value={filters.range} onChange={(e) => set("range", e.target.value as ExportFilters["range"])}>
              {DATE_RANGES.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          {filters.range === "custom" && (
            <>
              <label>
                From
                <input type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => set("from", e.target.value)} />
              </label>
              <label>
                To
                <input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => set("to", e.target.value)} />
              </label>
            </>
          )}
          <label>
            Country
            <select value={filters.country} onChange={(e) => setFilters((f) => ({ ...f, country: e.target.value, state: "", city: "" }))}>
              <option value="">All countries</option>
              {COUNTRY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            State / region
            <input list="xc-states" value={filters.state} onChange={(e) => setFilters((f) => ({ ...f, state: e.target.value, city: "" }))} placeholder={filters.country ? "Any" : "e.g. Maharashtra"} />
            <datalist id="xc-states">
              {states.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </label>
          <label>
            City
            <input list="xc-cities" value={filters.city} onChange={(e) => set("city", e.target.value)} placeholder="Any" />
            <datalist id="xc-cities">
              {cities.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          {meta.statuses && (
            <label>
              {meta.key === "collaborations" ? "Stage" : "Status"}
              <select value={filters.status} onChange={(e) => set("status", e.target.value)}>
                <option value="">Any status</option>
                {meta.statuses.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {meta.accountTypes && (
            <label>
              Account type
              <select value={filters.accountType} onChange={(e) => set("accountType", e.target.value)}>
                <option value="">All types</option>
                <option value="creator">Creator</option>
                <option value="brand">Brand</option>
                <option value="agency">Agency</option>
                <option value="sales">Sales team</option>
              </select>
            </label>
          )}
          {meta.amount && (
            <>
              <label>
                Amount from ({ADMIN_CURRENCY_CODE})
                <input type="number" min={0} value={filters.min} onChange={(e) => set("min", e.target.value)} placeholder="0" />
              </label>
              <label>
                Amount up to ({ADMIN_CURRENCY_CODE})
                <input type="number" min={0} value={filters.max} onChange={(e) => set("max", e.target.value)} placeholder="No limit" />
              </label>
            </>
          )}
          <label className="wide">
            Search
            <input value={filters.search} onChange={(e) => set("search", e.target.value)} placeholder={meta.searchHint} />
          </label>
        </div>
        <p className="xc-note">Country matches the account&apos;s country. State and city are looked for in the creator&apos;s profile location, the brand&apos;s headquarters and, for campaigns, the campaign&apos;s own location.</p>

        <details className="xc-cols">
          <summary>
            Columns <span>{columns.length} of {meta.columns.length} selected</span>
          </summary>
          <div className="xc-chips">
            {meta.columns.map((c) => (
              <button type="button" key={c.key} className={`xc-chip${columns.includes(c.key) ? " on" : ""}`} aria-pressed={columns.includes(c.key)} onClick={() => toggleColumn(c.key)}>
                {columns.includes(c.key) && <Icon name="check" size={11} />} {c.label}
              </button>
            ))}
          </div>
        </details>

        <div className="xc-actions">
          <button type="button" className="xc-btn gold" disabled={busy} onClick={() => run(key, filters, columns)}>
            {busy ? "Loading…" : dirty ? "Apply filters" : "Refresh"}
          </button>
        </div>
      </section>

      <section className="xc-panel" aria-label="Result" aria-busy={busy}>
        <div className="xc-result-head">
          <div>
            <b className="xc-count">{busy ? "Counting…" : ok ? `${ok.total.toLocaleString("en-US")} record${ok.total === 1 ? "" : "s"} match` : "—"}</b>
            {summary.length > 0 ? (
              <div className="xc-tags">
                {summary.map((s) => (
                  <span key={s}>{s}</span>
                ))}
              </div>
            ) : (
              <small>No filters: all records.</small>
            )}
            {dirty && !busy && <small className="xc-stale">Filters changed. Press “Apply filters” to update the count and the downloads.</small>}
          </div>
          <div className="xc-dl">
            <a className={`xc-btn${canDownload ? "" : " off"}`} href={canDownload ? href("csv") : undefined} aria-disabled={!canDownload} download>
              <Icon name="download" size={14} /> CSV
            </a>
            <a className={`xc-btn${canDownload ? "" : " off"}`} href={canDownload ? href("pdf") : undefined} aria-disabled={!canDownload} download>
              <Icon name="download" size={14} /> PDF
            </a>
          </div>
        </div>

        {preview && !preview.ok && <div className="xc-error">{preview.error}</div>}
        {ok && ok.capped && <div className="xc-warn">More than 20,000 records match, so the file holds the first 20,000. Add filters to narrow it down.</div>}
        {ok && ok.total > PDF_ROWS && <div className="xc-warn">A PDF holds the first {PDF_ROWS.toLocaleString("en-US")} records. The CSV has all {ok.total.toLocaleString("en-US")}.</div>}

        {ok &&
          (ok.rows.length === 0 ? (
            <div className="xc-empty">
              <Icon name="search" size={26} />
              <b>No records match these filters</b>
              <p>Try a wider period or remove a filter.</p>
            </div>
          ) : (
            <div className="xc-table-wrap">
              <table className="xc-table">
                <thead>
                  <tr>
                    {ok.columns.map((c) => (
                      <th key={c.key} className={c.kind === "money" || c.kind === "number" ? "r" : ""}>
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ok.rows.map((r, i) => (
                    <tr key={i}>
                      {ok.columns.map((c) => (
                        <td key={c.key} className={c.kind === "money" || c.kind === "number" ? "r" : ""}>
                          {formatCell(r[c.key] ?? null, c.kind) || <span className="xc-dash">—</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="xc-foot">
                Showing {ok.rows.length} of {ok.total.toLocaleString("en-US")}. The download has every matching record.
              </p>
            </div>
          ))}
      </section>

      <p className="xc-privacy">
        <Icon name="shield" size={13} /> Exports can contain personal data (names, emails, mobile numbers). Every download is recorded in the audit log with who took it and which filters were used.
      </p>
    </div>
  );
}
