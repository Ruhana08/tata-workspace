import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ bundleId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { bundleId } = await params;

  const db = getDb();
  const b = await db.prepare("SELECT * FROM bundles WHERE id = ?").get(bundleId) as Record<string, unknown> | undefined;
  if (!b) return notFoundResponse("Bundle tidak ditemukan.");

  const ctx = await resolveSubprojectAccess(auth.user, String(b.subproject_id));
  if (!ctx || !ctx.access.canManage) return denyResponse();

  await db.prepare("DELETE FROM bundles WHERE id = ?").run(bundleId);
  await logActivity({
    projectId: ctx.access.id,
    subprojectId: String(b.subproject_id),
    actor: auth.user,
    action: "Delete",
    entityType: "Bundle",
    entityLabel: `Menghapus bundle "${b.name}"`,
  });
  return NextResponse.json({ ok: true });
}
