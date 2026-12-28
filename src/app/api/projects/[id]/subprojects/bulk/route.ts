import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { dbTransaction, nowIso } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveProjectAccess } from "@/lib/server/access";

const bulkSubSchema = z.object({
  subprojectIds: z.array(z.string()).min(1, "Pilih minimal 1 subproject."),
  action: z.enum(["set_status", "delete"]),
  status: z.enum(["Draft", "Open", "Closed", "Completed"]).optional(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id: projectId } = await params;

  const access = await resolveProjectAccess(auth.user, projectId);
  if (!access) return notFoundResponse("Project tidak ditemukan.");
  if (!access.canManage) return denyResponse("Hanya Project Owner yang dapat mengelola subproject.");

  const body = await req.json();
  const parsed = bulkSubSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Permintaan tidak valid." }, { status: 400 });
  }

  const { subprojectIds, action, status } = parsed.data;
  let affected = 0;

  await dbTransaction(async (db) => {
    if (action === "set_status") {
      if (!status) throw new Error("Status tujuan wajib dipilih.");
      const stmt = db.prepare("UPDATE subprojects SET status = ?, updated_at = ? WHERE id = ? AND project_id = ?");
      const ts = nowIso();
      for (const sid of subprojectIds) {
        const res = await stmt.run(status, ts, sid, projectId);
        affected += Number(res.changes ?? 0);
      }
      await logActivity({
        projectId,
        actor: auth.user,
        action: "Update",
        entityType: "Subproject",
        entityLabel: `Mengubah status ${affected} subproject → ${status}`,
        afterData: { count: affected, status },
      }, db);
    } else if (action === "delete") {
      const getName = db.prepare("SELECT name FROM subprojects WHERE id = ? AND project_id = ?");
      const delStmt = db.prepare("DELETE FROM subprojects WHERE id = ? AND project_id = ?");
      const deletedNames: string[] = [];
      for (const sid of subprojectIds) {
        const row = await getName.get(sid, projectId) as { name: string } | undefined;
        if (!row) continue;
        const res = await delStmt.run(sid, projectId);
        if (Number(res.changes ?? 0) > 0) {
          affected++;
          deletedNames.push(row.name);
        }
      }
      await logActivity({
        projectId,
        actor: auth.user,
        action: "Delete",
        entityType: "Subproject",
        entityLabel: `Menghapus ${affected} subproject sekaligus (${deletedNames.join(", ")})`,
        beforeData: { deletedNames },
      }, db);
    }
  });

  return NextResponse.json({ ok: true, affected });
}
