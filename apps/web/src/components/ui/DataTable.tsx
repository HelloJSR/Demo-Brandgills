import type { ReactNode } from "react";
import { EmptyState } from "./EmptyState";
import { DrawerRow } from "./DrawerRow";

export interface Column<T> {
  label: string;
  render: (row: T) => ReactNode;
}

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
          {columns.map((c) => (
            <th key={c.label}>{c.label}</th>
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
            const cells = columns.map((c) => <td key={c.label}>{c.render(row)}</td>);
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
