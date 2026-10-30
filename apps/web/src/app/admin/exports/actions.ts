"use server";

import { getCurrentProfile } from "@/lib/auth/require-role";
import { adminCanAccess } from "@brandgills/shared";
import { loadDataset } from "@/lib/admin/exports/datasets";
import { datasetByKey, parseFilters, type ExportColumn, type Row } from "@/lib/admin/exports/meta";

// Admin → Data Export: the preview (how many records match and the first few).

export type PreviewResult = { ok: true; total: number; capped: boolean; columns: ExportColumn[]; rows: Row[] } | { ok: false; error: string };

export async function previewExport(datasetKey: string, filters: Record<string, string>, columnKeys: string[]): Promise<PreviewResult> {
  const me = await getCurrentProfile();
  if (me.account_type !== "admin" || !adminCanAccess(me.admin_role ?? null, "/admin/exports")) return { ok: false, error: "Your role can't export data." };
  const meta = datasetByKey(datasetKey);
  if (!meta) return { ok: false, error: "Unknown data set." };
  let data;
  try {
    data = await loadDataset(meta.key, parseFilters((k) => filters[k]), columnKeys);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? `Couldn't read this data: ${e.message}` : "Couldn't read this data set." };
  }
  if (!data) return { ok: false, error: "Couldn't read this data set." };
  return { ok: true, total: data.rows.length, capped: data.capped, columns: data.columns, rows: data.rows.slice(0, 15) };
}
