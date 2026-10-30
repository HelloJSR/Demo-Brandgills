import type { ReactNode } from "react";
import { EmptyState } from "./EmptyState";
import { DrawerRow } from "./DrawerRow";

export interface Column<T> {
  label: string;
  render: (row: T) => ReactNode;
  /** Numbers and amounts line up best on the right. */
  align?: "left" | "right" | "center";
  /** Fixed column width, e.g. "120px". */
  width?: string;
  /** Keep the cell on one line (dates, ids, amounts). */
  nowrap?: boolean;
}

const cls = (c: { align?: string; nowrap?: boolean }) => [c.align === "right" ? "col-right" : c.align === "center" ? "col-center" : "", c.nowrap ? "col-nowrap" : ""].filter(Boolean).join(" ") || undefined;

/** Optional: clicking a row opens its full details in the right side panel. */
export type RowDrawer<T> = (row: T) => { title: ReactNode; sub?: ReactNode; body: ReactNode; footer?: ReactNode; badge?: ReactNode; avatar?: string };

export function DataTable<T>({
  columns,
  rows,
  emptyTitle,
  emptyDesc,
  drawer,
}: {
  columns: Column<T>[];
  rows: T[];
  emptyTitle?: string;
  emptyDesc?: string;
  drawer?: RowDrawer<T>;
}) {
  return (
    <table className={`dtable${drawer ? " dtable-drawer" : ""}`}>
      <thead>
        <tr>
          {columns.map((c, ci) => (
            <th key={`${ci}-${c.label}`} className={cls(c)} style={c.width ? { width: c.width } : undefined}>
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={columns.length}>
              <EmptyState icon="search" title={emptyTitle ?? "No results"} desc={emptyDesc ?? "Nothing to show yet."} compact />
            </td>
          </tr>
        ) : (
          rows.map((row, i) => {
            const cells = columns.map((c, ci) => (
              <td key={`${ci}-${c.label}`} className={cls(c)}>
                {c.render(row)}
              </td>
            ));
            if (!drawer) return <tr key={i}>{cells}</tr>;
            const d = drawer(row);
            return (
              <DrawerRow key={i} title={d.title} sub={d.sub} details={d.body} footer={d.footer} badge={d.badge} avatar={d.avatar}>
                {cells}
              </DrawerRow>
            );
          })
        )}
      </tbody>
    </table>
  );
}
