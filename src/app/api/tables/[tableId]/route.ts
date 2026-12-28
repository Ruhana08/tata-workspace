import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb, nowIso } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveTableAccess } from "@/lib/server/access";

const patchSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(400).optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ tableId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { tableId } = await params;

  const ctx = await resolveTableAccess(auth.user, tableId);
  if (!ctx) return notFoundResponse("Tabel tidak ditemukan.");
  if (!ctx.access.canManage) return denyResponse("Hanya Project Owner yang dapat mengubah nama tabel.");

  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Input tidak valid." }, { status: 400 });

  const db = getDb();
  const cur = await db.prepare("SELECT name, description FROM custom_tables WHERE id = ?").get(tableId) as { name: string; description: string };
  const nextName = parsed.data.name?.trim() ?? cur.name;
  const nextDesc = parsed.data.description?.trim() ?? cur.description;

  await db.prepare("UPDATE custom_tables SET name = ?, description = ?, updated_at = ? WHERE id = ?").run(
    nextName,
    nextDesc,
    nowIso(),
    tableId
  );

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: ctx.table.subproject_id,
    actor: auth.user,
    action: "Config",
    entityType: "Table",
    entityLabel: `Mengubah tabel "${cur.name}" → "${nextName}"`,
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ tableId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { tableId } = await params;

  const ctx = await resolveTableAccess(auth.user, tableId);
  if (!ctx) return notFoundResponse("Tabel tidak ditemukan.");
  if (!ctx.access.canManage) return denyResponse("Hanya Project Owner yang dapat menghapus tabel.");

  const db = getDb();
  await db.prepare("DELETE FROM custom_tables WHERE id = ?").run(tableId);

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: ctx.table.subproject_id,
    actor: auth.user,
    action: "Delete",
    entityType: "Table",
    entityLabel: `Menghapus tabel "${ctx.table.name}"`,
  });

  return NextResponse.json({ ok: true });
}
