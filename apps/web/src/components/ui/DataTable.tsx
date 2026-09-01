import type { ReactNode } from "react";
import { EmptyState } from "./EmptyState";

export interface Column<T> {
  label: string;
  render: (row: T) => ReactNode;
}

export function DataTable<T>({ columns, rows, emptyTitle, emptyDesc }: { columns: Column<T>[]; rows: T[]; emptyTitle?: string; emptyDesc?: string }) {
  return (
    <table className="dtable">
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
          rows.map((row, i) => (
            <tr key={i}>
              {columns.map((c) => (
                <td key={c.label}>{c.render(row)}</td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}
