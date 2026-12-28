import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { getDb, nowIso, safeJsonParse } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveTableAccess } from "@/lib/server/access";
import { validateAndCoerceRecord } from "@/lib/server/validation";
import type { TableColumnDTO } from "@/lib/types";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ tableId: string; recId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { tableId, recId } = await params;

  const ctx = await resolveTableAccess(auth.user, tableId);
  if (!ctx) return notFoundResponse();
  if (!ctx.access.canEditData) return denyResponse("Role Viewer hanya dapat melihat data.");

  const db = getDb();
  const existing = await db
    .prepare("SELECT * FROM table_records WHERE id = ? AND table_id = ?")
    .get(recId, tableId) as Record<string, unknown> | undefined;
  if (!existing) return notFoundResponse("Data tidak ditemukan.");

  const body = await req.json();
  // Optimistic concurrency check (prevents silent overwrite when two members edit the same record)
  if (body.expectedVersion !== undefined && Number(body.expectedVersion) !== Number(existing.version)) {
    return NextResponse.json(
      {
        error: `Data baru saja diubah oleh ${existing.updated_by_name}. Muat ulang sebelum menyimpan.`,
        conflict: {
          version: Number(existing.version),
          updatedByName: String(existing.updated_by_name),
          updatedAt: String(existing.updated_at),
          data: safeJsonParse(existing.data_json, {}),
        },
      },
      { status: 409 }
    );
  }

  const colRows = await db.prepare("SELECT * FROM table_columns WHERE table_id = ? ORDER BY sort_order ASC").all(tableId) as Record<string, unknown>[];
  const columns: TableColumnDTO[] = colRows.map((c) => ({
    id: String(c.id),
    tableId: String(c.table_id),
    colKey: String(c.col_key),
    label: String(c.label),
    dataType: String(c.data_type) as TableColumnDTO["dataType"],
    isRequired: Boolean(c.is_required),
    options: safeJsonParse<string[]>(c.options_json, []),
    isHidden: Boolean(c.is_hidden),
    isMobilePrimary: Boolean(c.is_mobile_primary),
    sortOrder: Number(c.sort_order ?? 0),
  }));

  const validated = validateAndCoerceRecord(columns, body.data ?? body);
  if (!validated.ok) {
    return NextResponse.json(
      { error: "Beberapa isian belum sesuai validasi.", fieldErrors: validated.errors },
      { status: 400 }
    );
  }

  const beforeData = safeJsonParse<Record<string, unknown>>(existing.data_json, {});
  const ts = nowIso();
  await db.prepare(
    `UPDATE table_records SET data_json = ?, version = version + 1, updated_by_id = ?, updated_by_name = ?, updated_at = ?
     WHERE id = ?`
  ).run(JSON.stringify(validated.data), auth.user.id, auth.user.fullName, ts, recId);

  const labelCol = columns[0];
  const labelVal = labelCol ? String(validated.data[labelCol.colKey] ?? "Data") : "Data";
  await logActivity({
    projectId: ctx.access.id,
    subprojectId: ctx.table.subproject_id,
    actor: auth.user,
    action: "Update",
    entityType: "Record",
    entityLabel: `Mengubah "${labelVal}" di ${ctx.table.name}`,
    beforeData,
    afterData: validated.data,
  });

  return NextResponse.json({ ok: true, version: Number(existing.version) + 1, data: validated.data });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ tableId: string; recId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { tableId, recId } = await params;

  const ctx = await resolveTableAccess(auth.user, tableId);
  if (!ctx) return notFoundResponse();
  if (!ctx.access.canEditData) return denyResponse("Role Viewer hanya dapat melihat data.");

  const db = getDb();
  const existing = await db
    .prepare("SELECT * FROM table_records WHERE id = ? AND table_id = ?")
    .get(recId, tableId) as Record<string, unknown> | undefined;
  if (!existing) return notFoundResponse("Data tidak ditemukan.");

  const beforeData = safeJsonParse<Record<string, unknown>>(existing.data_json, {});
  const firstVal = Object.values(beforeData)[0];
  await db.prepare("DELETE FROM table_records WHERE id = ?").run(recId);

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: ctx.table.subproject_id,
    actor: auth.user,
    action: "Delete",
    entityType: "Record",
    entityLabel: `Menghapus "${String(firstVal ?? "Data")}" dari ${ctx.table.name}`,
    beforeData,
  });

  return NextResponse.json({ ok: true });
}
