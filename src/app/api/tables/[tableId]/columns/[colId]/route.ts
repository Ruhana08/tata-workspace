import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb, safeJsonParse } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveTableAccess } from "@/lib/server/access";

const patchSchema = z.object({
  label: z.string().min(1).max(100).optional(),
  dataType: z.enum(["text", "number", "date", "currency", "select", "multiselect", "checkbox", "phone", "email"]).optional(),
  isRequired: z.boolean().optional(),
  options: z.array(z.string()).optional(),
  isHidden: z.boolean().optional(),
  isMobilePrimary: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ tableId: string; colId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { tableId, colId } = await params;

  const ctx = await resolveTableAccess(auth.user, tableId);
  if (!ctx) return notFoundResponse();
  if (!ctx.access.canManage) return denyResponse("Hanya Project Owner yang dapat mengubah kolom.");

  const db = getDb();
  const col = await db.prepare("SELECT * FROM table_columns WHERE id = ? AND table_id = ?").get(colId, tableId) as Record<string, unknown> | undefined;
  if (!col) return notFoundResponse("Kolom tidak ditemukan.");

  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Input kolom tidak valid." }, { status: 400 });

  const nextType = parsed.data.dataType ?? String(col.data_type);
  // Check type compatibility when converting to number/currency so existing data isn't corrupted silently
  if ((nextType === "number" || nextType === "currency") && nextType !== col.data_type) {
    const records = await db.prepare("SELECT data_json FROM table_records WHERE table_id = ?").all(tableId) as { data_json: string }[];
    const colKey = String(col.col_key);
    let incompatible = 0;
    for (const r of records) {
      const obj = safeJsonParse<Record<string, unknown>>(r.data_json, {});
      const v = String(obj[colKey] ?? "").trim();
      if (!v) continue;
      const n = Number(v.replace(/[Rp\s]/gi, "").replace(/\./g, "").replace(/,/g, "."));
      if (!Number.isFinite(n)) incompatible++;
    }
    if (incompatible > 0) {
      return NextResponse.json(
        { error: `Tidak dapat mengubah tipe ke ${nextType}: ditemukan ${incompatible} nilai yang bukan angka.` },
        { status: 400 }
      );
    }
  }

  const nextLabel = parsed.data.label?.trim() ?? String(col.label);
  const nextReq = parsed.data.isRequired !== undefined ? (parsed.data.isRequired ? 1 : 0) : Number(col.is_required);
  const nextOpts = parsed.data.options ? JSON.stringify(parsed.data.options.map((s) => s.trim()).filter(Boolean)) : String(col.options_json);
  const nextHidden = parsed.data.isHidden !== undefined ? (parsed.data.isHidden ? 1 : 0) : Number(col.is_hidden);
  const nextMobile = parsed.data.isMobilePrimary !== undefined ? (parsed.data.isMobilePrimary ? 1 : 0) : Number(col.is_mobile_primary);

  await db.prepare(
    `UPDATE table_columns SET label = ?, data_type = ?, is_required = ?, options_json = ?, is_hidden = ?, is_mobile_primary = ?
     WHERE id = ?`
  ).run(nextLabel, nextType, nextReq, nextOpts, nextHidden, nextMobile, colId);

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: ctx.table.subproject_id,
    actor: auth.user,
    action: "Config",
    entityType: "Column",
    entityLabel: `Memperbarui kolom "${nextLabel}" (${nextType})`,
    beforeData: { label: col.label, dataType: col.data_type },
    afterData: { label: nextLabel, dataType: nextType },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ tableId: string; colId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { tableId, colId } = await params;

  const ctx = await resolveTableAccess(auth.user, tableId);
  if (!ctx) return notFoundResponse();
  if (!ctx.access.canManage) return denyResponse("Hanya Project Owner yang dapat menghapus kolom.");

  const db = getDb();
  const countRow = await db.prepare("SELECT COUNT(*) as cnt FROM table_columns WHERE table_id = ?").get(tableId) as { cnt: number | string };
  if (Number(countRow.cnt) <= 1) {
    return NextResponse.json({ error: "Tabel harus memiliki minimal 1 kolom." }, { status: 400 });
  }

  const col = await db.prepare("SELECT * FROM table_columns WHERE id = ? AND table_id = ?").get(colId, tableId) as Record<string, unknown> | undefined;
  if (!col) return notFoundResponse("Kolom tidak ditemukan.");

  await db.prepare("DELETE FROM table_columns WHERE id = ?").run(colId);

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: ctx.table.subproject_id,
    actor: auth.user,
    action: "Delete",
    entityType: "Column",
    entityLabel: `Menghapus kolom "${col.label}"`,
    beforeData: { colKey: col.col_key, label: col.label },
  });

  return NextResponse.json({ ok: true });
}
