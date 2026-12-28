import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { dbTransaction } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveTableAccess } from "@/lib/server/access";

const reorderSchema = z.object({
  orderedIds: z.array(z.string()).min(1),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ tableId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { tableId } = await params;

  const ctx = resolveTableAccess(auth.user, tableId);
  if (!ctx) return notFoundResponse();
  if (!ctx.access.canManage) return denyResponse();

  const body = await req.json();
  const parsed = reorderSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Daftar urutan kolom tidak valid." }, { status: 400 });

  dbTransaction((db) => {
    const stmt = db.prepare("UPDATE table_columns SET sort_order = ? WHERE id = ? AND table_id = ?");
    parsed.data.orderedIds.forEach((id, idx) => stmt.run(idx, id, tableId));
    logActivity({
      projectId: ctx.access.id,
      subprojectId: ctx.table.subproject_id,
      actor: auth.user,
      action: "Config",
      entityType: "Column",
      entityLabel: `Mengubah urutan kolom pada "${ctx.table.name}"`,
    });
  });

  return NextResponse.json({ ok: true });
}
