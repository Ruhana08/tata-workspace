import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { dbTransaction, newId, nowIso } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";
import { slugifyColKey } from "@/lib/server/validation";

const createTableSchema = z.object({
  name: z.string().min(1, "Nama tabel wajib diisi.").max(120),
  description: z.string().max(400).optional().default(""),
  columns: z.array(
    z.object({
      label: z.string().min(1),
      dataType: z.enum(["text", "number", "date", "currency", "select", "multiselect", "checkbox", "phone", "email"]),
      isRequired: z.boolean().optional().default(false),
      options: z.array(z.string()).optional().default([]),
      isMobilePrimary: z.boolean().optional().default(false),
    })
  ).min(1, "Tabel harus memiliki minimal 1 kolom."),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ subId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { subId } = await params;

  const ctx = await resolveSubprojectAccess(auth.user, subId);
  if (!ctx) return notFoundResponse();
  if (!ctx.access.canManage) return denyResponse("Hanya Project Owner yang dapat membuat tabel baru.");

  const body = await req.json();
  const parsed = createTableSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Data tabel tidak valid." }, { status: 400 });
  }

  const tblId = newId("tbl");
  const ts = nowIso();
  const usedKeys = new Set<string>();

  await dbTransaction(async (db) => {
    await db.prepare(
      `INSERT INTO custom_tables (id, subproject_id, name, description, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(tblId, subId, parsed.data.name.trim(), parsed.data.description.trim(), ts, ts);

    const insCol = db.prepare(
      `INSERT INTO table_columns (id, table_id, col_key, label, data_type, is_required, options_json, is_hidden, is_mobile_primary, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    );

    for (let idx = 0; idx < parsed.data.columns.length; idx++) {
      const c = parsed.data.columns[idx];
      let key = slugifyColKey(c.label, `kolom_${idx + 1}`);
      let suffix = 2;
      while (usedKeys.has(key)) {
        key = `${slugifyColKey(c.label)}_${suffix++}`;
      }
      usedKeys.add(key);

      await insCol.run(
        newId("col"),
        tblId,
        key,
        c.label.trim(),
        c.dataType,
        c.isRequired ? 1 : 0,
        JSON.stringify(c.options.filter(Boolean)),
        c.isMobilePrimary || idx === 0 ? 1 : 0,
        idx
      );
    }

    await logActivity({
      projectId: ctx.access.id,
      subprojectId: subId,
      actor: auth.user,
      action: "Create",
      entityType: "Table",
      entityLabel: `Membuat tabel "${parsed.data.name.trim()}" (${parsed.data.columns.length} kolom)`,
    }, db);
  });

  return NextResponse.json({ id: tblId }, { status: 201 });
}
