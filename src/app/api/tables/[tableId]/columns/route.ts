import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb, newId } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveTableAccess } from "@/lib/server/access";
import { slugifyColKey } from "@/lib/server/validation";

const colSchema = z.object({
  label: z.string().min(1, "Nama kolom wajib diisi.").max(100),
  dataType: z.enum(["text", "number", "date", "currency", "select", "multiselect", "checkbox", "phone", "email"]),
  isRequired: z.boolean().optional().default(false),
  options: z.array(z.string()).optional().default([]),
  isHidden: z.boolean().optional().default(false),
  isMobilePrimary: z.boolean().optional().default(false),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ tableId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { tableId } = await params;

  const ctx = await resolveTableAccess(auth.user, tableId);
  if (!ctx) return notFoundResponse("Tabel tidak ditemukan.");
  if (!ctx.access.canManage) return denyResponse("Hanya Project Owner yang dapat menambah kolom.");

  const body = await req.json();
  const parsed = colSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Data kolom tidak valid." }, { status: 400 });
  }

  if ((parsed.data.dataType === "select" || parsed.data.dataType === "multiselect") && parsed.data.options.filter(Boolean).length === 0) {
    return NextResponse.json({ error: "Kolom Select / Multi-select wajib memiliki minimal 1 opsi." }, { status: 400 });
  }

  const db = getDb();
  const existing = await db.prepare("SELECT col_key FROM table_columns WHERE table_id = ?").all(tableId) as { col_key: string }[];
  const used = new Set(existing.map((e) => e.col_key));
  let colKey = slugifyColKey(parsed.data.label, `kolom_${existing.length + 1}`);
  let n = 2;
  while (used.has(colKey)) {
    colKey = `${slugifyColKey(parsed.data.label)}_${n++}`;
  }

  const maxSort = await db.prepare("SELECT COALESCE(MAX(sort_order), -1) as m FROM table_columns WHERE table_id = ?").get(tableId) as { m: number };
  const id = newId("col");

  await db.prepare(
    `INSERT INTO table_columns (id, table_id, col_key, label, data_type, is_required, options_json, is_hidden, is_mobile_primary, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    tableId,
    colKey,
    parsed.data.label.trim(),
    parsed.data.dataType,
    parsed.data.isRequired ? 1 : 0,
    JSON.stringify(parsed.data.options.map((s) => s.trim()).filter(Boolean)),
    parsed.data.isHidden ? 1 : 0,
    parsed.data.isMobilePrimary ? 1 : 0,
    maxSort.m + 1
  );

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: ctx.table.subproject_id,
    actor: auth.user,
    action: "Config",
    entityType: "Column",
    entityLabel: `Menambahkan kolom "${parsed.data.label.trim()}" (${parsed.data.dataType})`,
    afterData: { colKey, label: parsed.data.label.trim(), dataType: parsed.data.dataType },
  });

  return NextResponse.json({ id, colKey }, { status: 201 });
}
