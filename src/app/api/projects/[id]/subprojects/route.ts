import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { dbTransaction, newId, nowIso } from "@/lib/server/db";
import { seedDefaultStatusesForSubproject } from "@/lib/server/migrations";
import { denyResponse, logActivity, notFoundResponse, resolveProjectAccess } from "@/lib/server/access";

const createSchema = z.object({
  name: z.string().min(2, "Nama subproject minimal 2 karakter.").max(120),
  description: z.string().max(600).optional().default(""),
  status: z.enum(["Draft", "Open", "Closed", "Completed"]).optional().default("Open"),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  modalAmount: z.number().nullable().optional(),
  createDefaultOrderTable: z.boolean().optional().default(true),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await params;

  const access = await resolveProjectAccess(auth.user, id);
  if (!access) return notFoundResponse();
  if (!access.canManage) return denyResponse("Hanya Project Owner yang dapat menambahkan subproject.");

  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Input tidak valid." }, { status: 400 });
  }

  const subId = newId("sub");
  const ts = nowIso();

  await dbTransaction(async (db) => {
    await db.prepare(
      `INSERT INTO subprojects (id, project_id, name, description, status, start_date, end_date, modal_amount, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      subId,
      id,
      parsed.data.name.trim(),
      parsed.data.description.trim(),
      parsed.data.status,
      parsed.data.startDate ?? null,
      parsed.data.endDate ?? null,
      parsed.data.modalAmount ?? null,
      ts,
      ts
    );

    await seedDefaultStatusesForSubproject(db, subId);

    if (parsed.data.createDefaultOrderTable) {
      const tblId = newId("tbl");
      await db.prepare(
        `INSERT INTO custom_tables (id, subproject_id, name, description, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(tblId, subId, `Pesanan ${parsed.data.name.trim()}`, "Tabel pesanan utama (bebas dikustomisasi).", ts, ts);

      const insCol = db.prepare(
        `INSERT INTO table_columns (id, table_id, col_key, label, data_type, is_required, options_json, is_hidden, is_mobile_primary, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
      );
      await insCol.run(newId("col"), tblId, "nama_pembeli", "Nama Pembeli", "text", 1, "[]", 1, 0);
      await insCol.run(newId("col"), tblId, "no_telepon", "No. Telepon", "phone", 0, "[]", 0, 1);
      await insCol.run(newId("col"), tblId, "jumlah", "Jumlah", "number", 1, "[]", 1, 2);
      await insCol.run(newId("col"), tblId, "total", "Total (Rp)", "currency", 1, "[]", 1, 3);
      await insCol.run(newId("col"), tblId, "status_bayar", "Status Bayar", "select", 1, JSON.stringify(["Lunas", "Belum Bayar"]), 1, 4);
    }

    await logActivity({
      projectId: id,
      subprojectId: subId,
      actor: auth.user,
      action: "Create",
      entityType: "Subproject",
      entityLabel: `Menambahkan subproject "${parsed.data.name.trim()}"`,
      afterData: { name: parsed.data.name.trim(), status: parsed.data.status },
    }, db);
  });

  return NextResponse.json({ id: subId }, { status: 201 });
}
