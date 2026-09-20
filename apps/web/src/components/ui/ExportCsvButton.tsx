"use client";

import { Icon } from "@/components/icons/Icon";

function toCsvValue(v: string | number): string {
  return `"${String(v).replace(/"/g, '""')}"`;
}

export function ExportCsvButton({ filename, headers, rows }: { filename: string; headers: string[]; rows: (string | number)[][] }) {
  function download() {
    const lines = [headers, ...rows].map((r) => r.map(toCsvValue).join(","));
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <button type="button" className="btn btn-secondary btn-sm" onClick={download}>
      <Icon name="download" size={13} /> Export CSV
    </button>
  );
}
