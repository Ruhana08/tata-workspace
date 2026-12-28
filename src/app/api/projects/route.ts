import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { dbTransaction, getDb, newId, nowIso } from "@/lib/server/db";
import { logActivity } from "@/lib/server/access";
import type { ProjectSummary } from "@/lib/types";

const createSchema = z.object({
  name: z.string().min(2, "Nama project minimal 2 karakter.").max(120),
  description: z.string().max(600).optional().default(""),
  visibility: z.enum(["Private", "Restricted", "Public"]).optional().default("Private"),
});

export async function GET() {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const db = getDb();
  const user = auth.user;

  const rows = await db
    .prepare(
      `SELECT
        p.id, p.name, p.description, p.owner_id, p.visibility, p.created_at, p.updated_at,
        u.full_name AS owner_name, u.email AS owner_email,
        pm.role AS member_role,
        (SELECT COUNT(*) FROM subprojects s WHERE s.project_id = p.id) AS subproject_count,
        (SELECT COUNT(*) FROM project_members m WHERE m.project_id = p.id) AS member_count,
        (SELECT al.actor_name || ' — ' || al.entity_label FROM activity_logs al WHERE al.project_id = p.id ORDER BY al.created_at DESC LIMIT 1) AS last_activity_text,
        (SELECT al.created_at FROM activity_logs al WHERE al.project_id = p.id ORDER BY al.created_at DESC LIMIT 1) AS last_activity_at
       FROM projects p
       JOIN users u ON u.id = p.owner_id
       LEFT JOIN project_members pm ON pm.project_id = p.id AND (pm.user_id = ? OR LOWER(pm.invited_email) = LOWER(?))
       WHERE p.owner_id = ?
          OR pm.id IS NOT NULL
          OR p.visibility = 'Public'
       ORDER BY p.updated_at DESC`
    )
    .all(user.id, user.email, user.id) as Record<string, unknown>[];

  const myProjects: ProjectSummary[] = [];
  const sharedProjects: ProjectSummary[] = [];

  for (const r of rows) {
    const isMine = String(r.owner_id) === user.id;
    const item: ProjectSummary = {
      id: String(r.id),
      name: String(r.name),
      description: String(r.description ?? ""),
      ownerId: String(r.owner_id),
      ownerName: String(r.owner_name),
      ownerEmail: String(r.owner_email),
      visibility: r.visibility as ProjectSummary["visibility"],
      role: isMine ? "Owner" : ((r.member_role as ProjectSummary["role"]) ?? "Viewer"),
      subprojectCount: Number(r.subproject_count ?? 0),
      memberCount: Number(r.member_count ?? 1),
      lastActivityText: r.last_activity_text ? String(r.last_activity_text) : null,
      lastActivityAt: r.last_activity_at ? String(r.last_activity_at) : null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
    if (isMine) myProjects.push(item);
    else sharedProjects.push(item);
  }

  return NextResponse.json({ myProjects, sharedProjects });
}

export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data project tidak valid." },
      { status: 400 }
    );
  }

  const projectId = newId("proj");
  const ts = nowIso();

  await dbTransaction(async (db) => {
    await db.prepare(
      `INSERT INTO projects (id, name, description, owner_id, visibility, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      projectId,
      parsed.data.name.trim(),
      parsed.data.description.trim(),
      auth.user.id,
      parsed.data.visibility,
      ts,
      ts
    );

    await db.prepare(
      `INSERT INTO project_members (id, project_id, user_id, invited_email, display_name, role, created_at)
       VALUES (?, ?, ?, ?, ?, 'Owner', ?)`
    ).run(newId("mem"), projectId, auth.user.id, auth.user.email, auth.user.fullName, ts);

    await logActivity({
      projectId,
      actor: auth.user,
      action: "Create",
      entityType: "Project",
      entityLabel: `Membuat project "${parsed.data.name.trim()}"`,
      afterData: { name: parsed.data.name.trim(), visibility: parsed.data.visibility },
    }, db);
  });

  return NextResponse.json({ id: projectId }, { status: 201 });
}
