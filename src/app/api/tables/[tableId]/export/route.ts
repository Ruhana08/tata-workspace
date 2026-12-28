import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireUser } from "@/lib/server/auth";
import { getDb, safeJsonParse } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveTableAccess } from "@/lib/server/access";
import { neutralizeSpreadsheetFormula } from "@/lib/server/validation";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ tableId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { tableId } = await params;

  const ctx = await resolveTableAccess(auth.user, tableId);
  if (!ctx) return notFoundResponse("Tabel tidak ditemukan.");
  if (!ctx.access.canRead) return denyResponse();

  const url = new URL(req.url);
  const format = url.searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  const filterKey = url.searchParams.get("filterKey") ?? "";
  const filterVal = url.searchParams.get("filterVal") ?? "";

  const db = getDb();
  const cols = await db
    .prepare("SELECT col_key, label FROM table_columns WHERE table_id = ? AND is_hidden = 0 ORDER BY sort_order ASC")
    .all(tableId) as { col_key: string; label: string }[];

  let records = (
    await db.prepare("SELECT data_json FROM table_records WHERE table_id = ? ORDER BY created_at DESC").all(tableId) as {
      data_json: string;
    }[]
  ).map((r) => safeJsonParse<Record<string, unknown>>(r.data_json, {}));

  if (filterKey && filterVal && filterVal !== "ALL") {
    records = records.filter((r) => {
      const v = r[filterKey];
      if (Array.isArray(v)) return v.includes(filterVal);
      return String(v ?? "") === filterVal;
    });
  }
  if (q) {
    records = records.filter((r) =>
      cols.some((c) => String(r[c.col_key] ?? "").toLowerCase().includes(q))
    );
  }

  const exportRows = records.map((rec) => {
    const out: Record<string, string | number | boolean> = {};
    cols.forEach((c) => {
      out[c.label] = neutralizeSpreadsheetFormula(rec[c.col_key]);
    });
    return out;
  });

  const ws = XLSX.utils.json_to_sheet(exportRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Data");

  const safeName = ctx.table.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "export";

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: ctx.table.subproject_id,
    actor: auth.user,
    action: "Export",
    entityType: "Table",
    entityLabel: `Mengekspor ${records.length} baris dari "${ctx.table.name}" ke ${format.toUpperCase()}`,
  });

  if (format === "csv") {
    const csv = XLSX.utils.sheet_to_csv(ws);
    return new NextResponse("\uFEFF" + csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeName}.csv"`,
      },
    });
  }

  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${safeName}.xlsx"`,
    },
  });
}
