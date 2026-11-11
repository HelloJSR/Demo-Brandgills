import { NextResponse } from "next/server";
import { getPlatformSettings } from "@/lib/platform-settings";
import { timeZoneForCountry } from "@/lib/timezone";
import { createClient } from "@/lib/supabase/server";
import { adminCanAccess, type AdminRole } from "@brandgills/shared";
import { logAdminAction } from "@/lib/admin/audit";
import { loadDataset } from "@/lib/admin/exports/datasets";
import { buildCsv, buildPdf } from "@/lib/admin/exports/render";
import { datasetByKey, describeFilters, parseFilters } from "@/lib/admin/exports/meta";

// Admin → Data Export: the file download. Only a signed-in admin whose role may
// open Data Export gets anything, and every download is written to the audit log.
export const maxDuration = 60;

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { data: me } = await supabase.from("profiles").select("account_type, admin_role, full_name, country").eq("id", user.id).maybeSingle();
  if (me?.account_type !== "admin" || !adminCanAccess((me.admin_role as AdminRole | null) ?? null, "/admin/exports")) {
    return NextResponse.json({ error: "Your role can't export data." }, { status: 403 });
  }

  const sp = new URL(request.url).searchParams;
  const meta = datasetByKey(sp.get("dataset"));
  if (!meta) return NextResponse.json({ error: "Unknown data set." }, { status: 400 });
  const format = sp.get("format") === "pdf" ? "pdf" : "csv";
  const filters = parseFilters((k) => sp.get(k));
  const columns = (sp.get("columns") ?? "").split(",").map((c) => c.trim()).filter(Boolean);

  let data;
  try {
    data = await loadDataset(meta.key, filters, columns);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? `Couldn't read this data: ${e.message}` : "Couldn't read this data set." }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "Couldn't read this data set." }, { status: 500 });

  await logAdminAction(user.id, "data.export", { entityType: "export", entityId: meta.key, metadata: { format, rows: data.rows.length, filters, columns: data.columns.map((c) => c.key) } });

  const stamp = new Date().toISOString().slice(0, 10);
  const name = `brandgills-${meta.key}-${stamp}.${format}`;
  const headers = { "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" };
  if (format === "csv") return new NextResponse(buildCsv(data.columns, data.rows), { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" } });
  const pdf = buildPdf({ title: meta.label, filters: describeFilters(filters, meta), columns: data.columns, rows: data.rows, total: data.rows.length, capped: data.capped, company: (await getPlatformSettings()).billing.company_name || undefined, timeZone: timeZoneForCountry(me.country), generatedBy: me.full_name || "an admin" });
  return new NextResponse(new Uint8Array(pdf), { headers: { ...headers, "Content-Type": "application/pdf" } });
}
