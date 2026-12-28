import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { getDb, newId, nowIso, safeJsonParse } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveTableAccess } from "@/lib/server/access";
import { validateAndCoerceRecord } from "@/lib/server/validation";
import type { TableColumnDTO } from "@/lib/types";

async function loadColumns(tableId: string): Promise<TableColumnDTO[]> {
  const db = getDb();
  const rows = await db
    .prepare("SELECT * FROM table_columns WHERE table_id = ? ORDER BY sort_order ASC")
    .all<Record<string, unknown>>(tableId);
  return rows.map((c) => ({
    id: String(c.id),
    tableId: String(c.table_id),
    colKey: String(c.col_key),
    label: String(c.label),
    dataType: String(c.data_type) as TableColumnDTO["dataType"],
    isRequired: Boolean(Number(c.is_required ?? 0)),
    options: safeJsonParse<string[]>(c.options_json, []),
    isHidden: Boolean(Number(c.is_hidden ?? 0)),
    isMobilePrimary: Boolean(Number(c.is_mobile_primary ?? 0)),
    sortOrder: Number(c.sort_order ?? 0),
  }));
}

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
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  const filterKey = url.searchParams.get("filterKey") ?? "";
  const filterVal = url.searchParams.get("filterVal") ?? "";
  const sortKey = url.searchParams.get("sortKey") ?? "";
  const sortDir = url.searchParams.get("sortDir") === "desc" ? "desc" : "asc";
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(5, Number(url.searchParams.get("pageSize") ?? 25)));

  const columns = await loadColumns(tableId);
  const db = getDb();
  const rawRows = await db
    .prepare("SELECT * FROM table_records WHERE table_id = ? ORDER BY created_at DESC")
    .all(tableId) as Record<string, unknown>[];

  let parsedRows = rawRows.map((r) => ({
    id: String(r.id),
    tableId: String(r.table_id),
    data: safeJsonParse<Record<string, string | number | boolean | string[]>>(r.data_json, {}),
    version: Number(r.version ?? 1),
    updatedByName: String(r.updated_by_name ?? ""),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  // Dynamic summary computed across ALL rows in this table (only when supporting columns exist)
  const currencyCol = columns.find((c) => c.dataType === "currency");
  const numberCol = columns.find((c) => c.dataType === "number");
  const statusCol = columns.find((c) => c.dataType === "select");

  const summary = {
    totalRecords: parsedRows.length,
    totalCurrency: currencyCol
      ? parsedRows.reduce((s, r) => s + Number(r.data[currencyCol.colKey] || 0), 0)
      : null,
    currencyLabel: currencyCol?.label ?? null,
    totalQuantity: numberCol
      ? parsedRows.reduce((s, r) => s + Number(r.data[numberCol.colKey] || 0), 0)
      : null,
    quantityLabel: numberCol?.label ?? null,
    statusBreakdown: statusCol
      ? statusCol.options.map((opt) => ({
          label: opt,
          count: parsedRows.filter((r) => String(r.data[statusCol.colKey] ?? "") === opt).length,
        }))
      : [],
  };

  if (filterKey && filterVal && filterVal !== "ALL") {
    parsedRows = parsedRows.filter((r) => {
      const v = r.data[filterKey];
      if (Array.isArray(v)) return v.includes(filterVal);
      if (typeof v === "boolean") return String(v) === filterVal;
      return String(v ?? "") === filterVal;
    });
  }

  if (q) {
    parsedRows = parsedRows.filter((r) =>
      columns.some((c) => {
        const v = r.data[c.colKey];
        const text = Array.isArray(v) ? v.join(" ") : String(v ?? "");
        return text.toLowerCase().includes(q);
      })
    );
  }

  if (sortKey) {
    const col = columns.find((c) => c.colKey === sortKey);
    parsedRows.sort((a, b) => {
      const av = a.data[sortKey];
      const bv = b.data[sortKey];
      let cmp = 0;
      if (col && (col.dataType === "number" || col.dataType === "currency")) {
        cmp = Number(av || 0) - Number(bv || 0);
      } else if (col && col.dataType === "checkbox") {
        cmp = Number(Boolean(av)) - Number(Boolean(bv));
      } else {
        cmp = String(av ?? "").localeCompare(String(bv ?? ""), "id");
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }

  const totalFiltered = parsedRows.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;

  return NextResponse.json({
    columns,
    records: parsedRows.slice(start, start + pageSize),
    pagination: {
      page: safePage,
      pageSize,
      totalFiltered,
      totalPages,
    },
    summary,
  });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ tableId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { tableId } = await params;

  const ctx = await resolveTableAccess(auth.user, tableId);
  if (!ctx) return notFoundResponse("Tabel tidak ditemukan.");
  if (!ctx.access.canEditData) return denyResponse("Role Viewer hanya dapat melihat data.");

  const body = await req.json();
  const columns = await loadColumns(tableId);
  const validated = validateAndCoerceRecord(columns, body.data ?? body);

  if (!validated.ok) {
    return NextResponse.json(
      { error: "Beberapa isian belum sesuai validasi.", fieldErrors: validated.errors },
      { status: 400 }
    );
  }

  const recId = newId("rec");
  const ts = nowIso();
  const db = getDb();

  await db.prepare(
    `INSERT INTO table_records (id, table_id, data_json, version, updated_by_id, updated_by_name, created_at, updated_at)
     VALUES (?, ?, ?, 1, ?, ?, ?, ?)`
  ).run(recId, tableId, JSON.stringify(validated.data), auth.user.id, auth.user.fullName, ts, ts);

  const labelCol = columns[0];
  const labelVal = labelCol ? String(validated.data[labelCol.colKey] ?? "Data baru") : "Data baru";
  await logActivity({
    projectId: ctx.access.id,
    subprojectId: ctx.table.subproject_id,
    actor: auth.user,
    action: "Create",
    entityType: "Record",
    entityLabel: `Menambahkan "${labelVal}" di ${ctx.table.name}`,
    afterData: validated.data,
  });

  return NextResponse.json({ id: recId, data: validated.data }, { status: 201 });
}
