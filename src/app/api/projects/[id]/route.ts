import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb, nowIso, safeJsonParse } from "@/lib/server/db";
import {
  denyResponse,
  logActivity,
  notFoundResponse,
  resolveProjectAccess,
} from "@/lib/server/access";

const patchSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  description: z.string().max(600).optional(),
  visibility: z.enum(["Private", "Restricted", "Public"]).optional(),
});

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await params;

  const access = await resolveProjectAccess(auth.user, id);
  if (!access) return notFoundResponse("Project tidak ditemukan.");
  if (!access.canRead) return denyResponse();

  const db = getDb();
  const [projectRow, subprojects, members, recentLogs] = await Promise.all([
    db
      .prepare(
        `SELECT p.*, u.full_name AS owner_name, u.email AS owner_email
         FROM projects p
         JOIN users u ON u.id = p.owner_id
         WHERE p.id = ?`
      )
      .get<Record<string, unknown>>(id),
    db
      .prepare(
        `SELECT s.*,
          (SELECT COUNT(*) FROM products pr WHERE pr.subproject_id = s.id) AS product_count,
          (SELECT COUNT(*) FROM bundles b WHERE b.subproject_id = s.id) AS bundle_count,
          (SELECT COUNT(*) FROM custom_tables ct WHERE ct.subproject_id = s.id) AS table_count,
          (SELECT COUNT(*) FROM table_records tr JOIN custom_tables ct2 ON ct2.id = tr.table_id WHERE ct2.subproject_id = s.id) AS record_count
         FROM subprojects s
         WHERE s.project_id = ?
         ORDER BY s.created_at DESC`
      )
      .all<Record<string, unknown>>(id),
    db
      .prepare("SELECT * FROM project_members WHERE project_id = ? ORDER BY CASE role WHEN 'Owner' THEN 1 WHEN 'Editor' THEN 2 ELSE 3 END, created_at ASC")
      .all<Record<string, unknown>>(id),
    db
      .prepare(
        `SELECT al.*, s.name AS subproject_name
         FROM activity_logs al
         LEFT JOIN subprojects s ON s.id = al.subproject_id
         WHERE al.project_id = ?
         ORDER BY al.created_at DESC
         LIMIT 10`
      )
      .all<Record<string, unknown>>(id),
  ]);
  if (!projectRow) return notFoundResponse("Project tidak ditemukan.");

  return NextResponse.json({
    project: {
      id: String(projectRow.id),
      name: String(projectRow.name),
      description: String(projectRow.description ?? ""),
      ownerId: String(projectRow.owner_id),
      ownerName: String(projectRow.owner_name),
      ownerEmail: String(projectRow.owner_email),
      visibility: projectRow.visibility,
      role: access.role,
      canEditData: access.canEditData,
      canManage: access.canManage,
      createdAt: String(projectRow.created_at),
      updatedAt: String(projectRow.updated_at),
    },
    subprojects: subprojects.map((s) => ({
      id: String(s.id),
      projectId: String(s.project_id),
      name: String(s.name),
      description: String(s.description ?? ""),
      status: String(s.status),
      startDate: s.start_date ? String(s.start_date) : null,
      endDate: s.end_date ? String(s.end_date) : null,
      modalAmount: s.modal_amount !== null ? Number(s.modal_amount) : null,
      productCount: Number(s.product_count ?? 0),
      bundleCount: Number(s.bundle_count ?? 0),
      tableCount: Number(s.table_count ?? 0),
      recordCount: Number(s.record_count ?? 0),
      createdAt: String(s.created_at),
      updatedAt: String(s.updated_at),
    })),
    members: members.map((m) => ({
      id: String(m.id),
      projectId: String(m.project_id),
      userId: m.user_id ? String(m.user_id) : null,
      invitedEmail: String(m.invited_email),
      displayName: String(m.display_name),
      role: String(m.role),
      createdAt: String(m.created_at),
    })),
    recentLogs: recentLogs.map((l) => ({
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
    })),
  });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await params;

  const access = await resolveProjectAccess(auth.user, id);
  if (!access) return notFoundResponse("Project tidak ditemukan.");
  if (!access.canManage) return denyResponse("Hanya Project Owner yang dapat mengubah pengaturan project.");

  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Input tidak valid." }, { status: 400 });
  }

  const nextName = parsed.data.name?.trim() ?? access.name;
  const nextDesc = parsed.data.description?.trim() ?? access.description;
  const nextVis = parsed.data.visibility ?? access.visibility;

  const db = getDb();
  await db.prepare("UPDATE projects SET name = ?, description = ?, visibility = ?, updated_at = ? WHERE id = ?").run(
    nextName,
    nextDesc,
    nextVis,
    nowIso(),
    id
  );

  await logActivity({
    projectId: id,
    actor: auth.user,
    action: nextVis !== access.visibility ? "Config" : "Update",
    entityType: "Project",
    entityLabel:
      nextVis !== access.visibility
        ? `Mengubah visibilitas project → ${nextVis}`
        : `Memperbarui informasi project "${nextName}"`,
    beforeData: { name: access.name, description: access.description, visibility: access.visibility },
    afterData: { name: nextName, description: nextDesc, visibility: nextVis },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id } = await params;

  const access = await resolveProjectAccess(auth.user, id);
  if (!access) return notFoundResponse("Project tidak ditemukan.");
  if (!access.canManage) return denyResponse("Hanya Project Owner yang dapat menghapus project.");

  const db = getDb();
  await db.prepare("DELETE FROM projects WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
