"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DatePicker } from "@/components/ui/DatePicker";
import { DATE_RANGES } from "@/lib/date-range";

export interface ReportFilterField {
  key: string;
  label: string;
  options: { value: string; label: string }[];
}

/** Reports filter bar: every choice is kept in the address, so a filtered report can be shared or reloaded. */
export function ReportFilters({ fields }: { fields: ReportFilterField[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const get = (k: string) => params.get(k) ?? "";
  const set = (changes: Record<string, string>) => {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v) sp.set(k, v);
      else sp.delete(k);
    }
    const q = sp.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };
  const range = get("range") || "all";
  const active = fields.filter((f) => get(f.key));

  return (
    <div className="card rp-filters">
      <div className="rp-filter">
        <CustomSelect ariaLabel="Date range" value={range} onChange={(v) => set({ range: v === "all" ? "" : v, ...(v === "custom" ? {} : { from: "", to: "" }) })} options={DATE_RANGES.map((r) => ({ value: r.key, label: r.label }))} />
      </div>
      {range === "custom" && (
        <>
          <div className="rp-filter rp-date">
            <DatePicker name="rp_from" value={get("from")} onChange={(v) => set({ from: v })} max={get("to") || undefined} placeholder="From" />
          </div>
          <div className="rp-filter rp-date">
            <DatePicker name="rp_to" value={get("to")} onChange={(v) => set({ to: v })} min={get("from") || undefined} placeholder="To" />
          </div>
        </>
      )}
      {fields.map((f) =>
        f.options.length > 1 ? (
          <div className="rp-filter" key={f.key}>
            <CustomSelect ariaLabel={f.label} value={get(f.key)} onChange={(v) => set({ [f.key]: v })} options={[{ value: "", label: f.label }, ...f.options]} />
          </div>
        ) : null,
      )}
      {(active.length > 0 || range !== "all") && (
        <button type="button" className="fx-clear" onClick={() => set(Object.fromEntries(["range", "from", "to", ...fields.map((f) => f.key)].map((k) => [k, ""])))}>
          Clear filters
        </button>
      )}
    </div>
  );
}
