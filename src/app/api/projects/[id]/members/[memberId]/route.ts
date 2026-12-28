import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveProjectAccess } from "@/lib/server/access";

const patchSchema = z.object({
  role: z.enum(["Editor", "Viewer"]),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string; memberId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id, memberId } = await params;

  const access = await resolveProjectAccess(auth.user, id);
  if (!access) return notFoundResponse();
  if (!access.canManage) return denyResponse("Hanya Project Owner yang dapat mengubah role.");

  const db = getDb();
  const member = await db
    .prepare("SELECT * FROM project_members WHERE id = ? AND project_id = ?")
    .get(memberId, id) as Record<string, unknown> | undefined;
  if (!member) return notFoundResponse("Anggota tidak ditemukan.");
  if (member.role === "Owner") {
    return NextResponse.json({ error: "Role Project Owner tidak dapat diubah." }, { status: 400 });
  }

  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Role tidak valid." }, { status: 400 });
  }

  await db.prepare("UPDATE project_members SET role = ? WHERE id = ?").run(parsed.data.role, memberId);

  await logActivity({
    projectId: id,
    actor: auth.user,
    action: "Config",
    entityType: "Member",
    entityLabel: `Mengubah role ${member.display_name} → ${parsed.data.role}`,
    beforeData: { role: member.role },
    afterData: { role: parsed.data.role },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string; memberId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { id, memberId } = await params;

  const access = await resolveProjectAccess(auth.user, id);
  if (!access) return notFoundResponse();
  if (!access.canManage) return denyResponse("Hanya Project Owner yang dapat menghapus anggota.");

  const db = getDb();
  const member = await db
    .prepare("SELECT * FROM project_members WHERE id = ? AND project_id = ?")
    .get(memberId, id) as Record<string, unknown> | undefined;
  if (!member) return notFoundResponse("Anggota tidak ditemukan.");
  if (member.role === "Owner") {
    return NextResponse.json({ error: "Project Owner tidak dapat dihapus." }, { status: 400 });
  }

  await db.prepare("DELETE FROM project_members WHERE id = ?").run(memberId);

  await logActivity({
    projectId: id,
    actor: auth.user,
    action: "Delete",
    entityType: "Member",
    entityLabel: `Menghapus ${member.display_name} dari project`,
    beforeData: { email: member.invited_email, role: member.role },
  });

  return NextResponse.json({ ok: true });
}
