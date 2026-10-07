import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { DateRangeFilter } from "@/components/admin/DateRangeFilter";
import { FilterSelect } from "@/components/admin/FilterSelect";

// Server-rendered building blocks shared by every Admin Portal list page.
// Filters are a plain GET <form>, so filtering/pagination work without any
// client JS and every filtered view has a shareable URL.

export function StatusBadge({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export interface FilterSelect {
  name: string;
  label: string;
  options: { value: string; label: string }[];
}

export function FilterBar({
  basePath,
  values,
  search,
  selects = [],
  texts = [],
  dates,
  right,
  rightBefore,
  hidden = {},
}: {
  basePath: string;
  values: Record<string, string | undefined>;
  search?: { placeholder: string };
  selects?: FilterSelect[];
  /** Extra free-text filters beside the main search (e.g. a city). */
  texts?: { name: string; placeholder: string; type?: "text" | "number" }[];
  dates?: boolean;
  right?: ReactNode;
  /** Sits just left of `right` (e.g. a grid / list toggle before Export). */
  rightBefore?: ReactNode;
  /** Params that aren't filters but must survive a filter submit (e.g. the active tab). */
  hidden?: Record<string, string>;
}) {
  const hasFilters = Object.entries(values).some(([k, v]) => k !== "page" && !(k in hidden) && !!v);
  const clearHref = Object.keys(hidden).length ? `${basePath}?${new URLSearchParams(hidden)}` : basePath;
  return (
    <div className="table-toolbar admin-filter-bar">
      <form method="get" action={basePath} className="tt-left admin-filter-form">
        {Object.entries(hidden).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        {search && (
          <div className="toolbar-search">
            <Icon name="search" size={14} />
            <input name="q" defaultValue={values.q ?? ""} placeholder={search.placeholder} />
          </div>
        )}
        {selects.map((s) => (
          <FilterSelect key={s.name} name={s.name} label={s.label} options={s.options} value={values[s.name]} />
        ))}
        {texts.map((t) => (
          <input key={t.name} type={t.type ?? "text"} min={t.type === "number" ? 0 : undefined} step={t.type === "number" ? "any" : undefined} name={t.name} defaultValue={values[t.name] ?? ""} placeholder={t.placeholder} aria-label={t.placeholder} className="admin-filter-text" />
        ))}
        {dates && <DateRangeFilter key={`${values.from ?? ""}|${values.to ?? ""}|${values.range ?? ""}`} from={values.from} to={values.to} range={values.range} />}
        <button type="submit" className="btn btn-secondary btn-sm">
          <Icon name="filter" size={13} /> Apply
        </button>
        {hasFilters && (
          <Link href={clearHref} className="link text-xs">
            Clear
          </Link>
        )}
      </form>
      {(right || rightBefore) && (
        <div className="admin-filter-right">
          {rightBefore}
          {right}
        </div>
      )}
    </div>
  );
}

export function Pagination({
  basePath,
  values,
  page,
  pageSize,
  total,
}: {
  basePath: string;
  values: Record<string, string | undefined>;
  page: number;
  pageSize: number;
  total: number;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const hrefFor = (p: number) => {
    const params = new URLSearchParams();
    Object.entries(values).forEach(([k, v]) => {
      if (v && k !== "page") params.set(k, v);
    });
    if (p > 1) params.set("page", String(p));
    const qs = params.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);

  return (
    <div className="table-footer admin-pagination">
      <span className="text-xs text-muted">
        {total === 0 ? "No records" : `Showing ${start}–${end} of ${total}`}
      </span>
      {pages > 1 && (
        <div className="pagination">
          {page > 1 ? (
            <Link href={hrefFor(page - 1)} className="page-btn">
              <Icon name="chevronLeft" size={13} />
            </Link>
          ) : null}
          <span className="page-btn active">
            {page} / {pages}
          </span>
          {page < pages ? (
            <Link href={hrefFor(page + 1)} className="page-btn">
              <Icon name="chevronRight" size={13} />
            </Link>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Label/value rows for detail pages. */
export function KeyValueList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="admin-kv">
      {items.map((it) => (
        <div className="admin-kv-row" key={it.label}>
          <dt>{it.label}</dt>
          <dd>{it.value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SectionCard({ title, actions, children, flush }: { title: string; actions?: ReactNode; children: ReactNode; flush?: boolean }) {
  return (
    <div className={`card mb-16${flush ? " admin-card-flush" : ""}`}>
      <div className="card-header">
        <h3>{title}</h3>
        {actions}
      </div>
      {children}
    </div>
  );
}

/** A details table: grouped Field | Value rows, with a header row per group. Empty values show a dash. */
export function DetailsTable({ groups }: { groups: { title: string; icon?: IconName; rows: { label: string; value: ReactNode }[] }[] }) {
  return (
    <table className="dtable dtl">
      <tbody>
        {groups.map((g) => (
          <Fragment key={g.title}>
            <tr className="dtl-group">
              <th colSpan={2}>
                <span className="dtl-group-title">
                  {g.icon && <Icon name={g.icon} size={13} />}
                  {g.title}
                </span>
              </th>
            </tr>
            {g.rows.map((r) => (
              <tr key={r.label}>
                <td className="dtl-label">{r.label}</td>
                <td className="dtl-value">{r.value === null || r.value === undefined || r.value === "" ? <span className="text-muted">—</span> : r.value}</td>
              </tr>
            ))}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}
