import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { getDb, safeJsonParse } from "@/lib/server/db";
import { denyResponse, notFoundResponse, resolveProjectAccess } from "@/lib/server/access";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await params;

  const access = await resolveProjectAccess(auth.user, id);
  if (!access) return notFoundResponse();
  if (!access.canRead) return denyResponse();

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  const action = url.searchParams.get("action") ?? "ALL";

  const db = getDb();
  const rows = await db
    .prepare(
      `SELECT al.*, s.name AS subproject_name
       FROM activity_logs al
       LEFT JOIN subprojects s ON s.id = al.subproject_id
       WHERE al.project_id = ?
       ORDER BY al.created_at DESC
       LIMIT 200`
    )
    .all(id) as Record<string, unknown>[];

  const logs = rows
    .filter((r) => {
      if (action !== "ALL" && String(r.action) !== action) return false;
      if (!q) return true;
      return (
        String(r.actor_name).toLowerCase().includes(q) ||
        String(r.entity_label).toLowerCase().includes(q) ||
        String(r.entity_type).toLowerCase().includes(q)
      );
    })
    .map((l) => ({
      id: String(l.id),
      projectId: String(l.project_id),
      subprojectId: l.subproject_id ? String(l.subproject_id) : null,
      subprojectName: l.subproject_name ? String(l.subproject_name) : null,
      actorName: String(l.actor_name),
      action: String(l.action),
      entityType: String(l.entity_type),
      entityLabel: String(l.entity_label),
      beforeData: safeJsonParse(l.before_json, null),
      afterData: safeJsonParse(l.after_json, null),
      createdAt: String(l.created_at),
    }));

  return NextResponse.json({
    projectName: access.name,
    logs,
  });
}
