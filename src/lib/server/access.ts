import { NextResponse } from "next/server";
import type { AuthUser, Role, Visibility } from "@/lib/types";
import { getDb, newId, nowIso, type DbClient } from "./db";

export interface ProjectAccess {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  visibility: Visibility;
  role: Role | null;
  canRead: boolean;
  canEditData: boolean;
  canManage: boolean;
}

/**
 * Authoritative server-side RBAC check.
 * IMPORTANT: Platform Owners do NOT automatically get access to Private/Restricted projects!
 */
export async function resolveProjectAccess(
  user: AuthUser,
  projectId: string
): Promise<ProjectAccess | null> {
  const db = getDb();
  const project = await db
    .prepare("SELECT id, name, description, owner_id, visibility FROM projects WHERE id = ?")
    .get<{ id: string; name: string; description: string; owner_id: string; visibility: Visibility }>(
      projectId
    );

  if (!project) return null;

  let role: Role | null = null;
  if (project.owner_id === user.id) {
    role = "Owner";
  } else {
    const member = await db
      .prepare(
        "SELECT role FROM project_members WHERE project_id = ? AND (user_id = ? OR LOWER(invited_email) = LOWER(?)) LIMIT 1"
      )
      .get<{ role: Role }>(projectId, user.id, user.email);
    if (member) role = member.role;
  }

  const canRead = role !== null || project.visibility === "Public";
  const effectiveRole: Role | null = role ?? (project.visibility === "Public" ? "Viewer" : null);
  const canEditData = effectiveRole === "Owner" || effectiveRole === "Editor";
  const canManage = effectiveRole === "Owner";

  return {
    id: project.id,
    name: project.name,
    description: project.description,
    ownerId: project.owner_id,
    visibility: project.visibility,
    role: effectiveRole,
    canRead,
    canEditData,
    canManage,
  };
}

export async function resolveSubprojectAccess(user: AuthUser, subprojectId: string) {
  const db = getDb();
  const row = await db
    .prepare("SELECT id, project_id, name FROM subprojects WHERE id = ?")
    .get<{ id: string; project_id: string; name: string }>(subprojectId);
  if (!row) return null;
  const access = await resolveProjectAccess(user, row.project_id);
  if (!access) return null;
  return { subproject: row, access };
}

export async function resolveTableAccess(user: AuthUser, tableId: string) {
  const db = getDb();
  const row = await db
    .prepare(
      `SELECT t.id, t.subproject_id, t.name, s.project_id
       FROM custom_tables t
       JOIN subprojects s ON s.id = t.subproject_id
       WHERE t.id = ?`
    )
    .get<{ id: string; subproject_id: string; name: string; project_id: string }>(tableId);
  if (!row) return null;
  const access = await resolveProjectAccess(user, row.project_id);
  if (!access) return null;
  return { table: row, access };
}

export function denyResponse(message = "Anda tidak memiliki izin untuk mengakses resource ini.") {
  return NextResponse.json({ error: message }, { status: 403 });
}

export function notFoundResponse(message = "Data tidak ditemukan.") {
  return NextResponse.json({ error: message }, { status: 404 });
}

export async function logActivity(
  params: {
    projectId: string;
    subprojectId?: string | null;
    actor: AuthUser;
    action: "Create" | "Update" | "Delete" | "Import" | "Export" | "Config";
    entityType: string;
    entityLabel: string;
    beforeData?: Record<string, unknown> | null;
    afterData?: Record<string, unknown> | null;
  },
  tx?: DbClient
): Promise<void> {
  const db = tx ?? getDb();
  const ts = nowIso();
  await db
    .prepare(
      `INSERT INTO activity_logs (id, project_id, subproject_id, actor_id, actor_name, action, entity_type, entity_label, before_json, after_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      newId("log"),
      params.projectId,
      params.subprojectId ?? null,
      params.actor.id,
      params.actor.fullName,
      params.action,
      params.entityType,
      params.entityLabel,
      params.beforeData ? JSON.stringify(params.beforeData) : null,
      params.afterData ? JSON.stringify(params.afterData) : null,
      ts
    );

  await db.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(ts, params.projectId);
  if (params.subprojectId) {
    await db
      .prepare("UPDATE subprojects SET updated_at = ? WHERE id = ?")
      .run(ts, params.subprojectId);
  }
}
