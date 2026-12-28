import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb, newId, nowIso } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveProjectAccess } from "@/lib/server/access";

const inviteSchema = z.object({
  displayName: z.string().min(2, "Nama minimal 2 karakter.").max(100),
  email: z.string().email("Format email tidak valid."),
  role: z.enum(["Editor", "Viewer"]),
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
  if (!access.canManage) return denyResponse("Hanya Project Owner yang dapat mengundang anggota.");

  const body = await req.json();
  const parsed = inviteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Data anggota tidak valid." }, { status: 400 });
  }

  const email = parsed.data.email.trim().toLowerCase();
  const db = getDb();

  const existing = await db
    .prepare("SELECT id FROM project_members WHERE project_id = ? AND LOWER(invited_email) = ?")
    .get(id, email);
  if (existing) {
    return NextResponse.json({ error: "Anggota dengan email tersebut sudah ada di project ini." }, { status: 409 });
  }

  const matchedUser = await db
    .prepare("SELECT id, full_name FROM users WHERE LOWER(email) = ?")
    .get(email) as { id: string; full_name: string } | undefined;

  const memId = newId("mem");
  const displayName = matchedUser?.full_name || parsed.data.displayName.trim();

  await db.prepare(
    `INSERT INTO project_members (id, project_id, user_id, invited_email, display_name, role, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(memId, id, matchedUser?.id ?? null, email, displayName, parsed.data.role, nowIso());

  await logActivity({
    projectId: id,
    actor: auth.user,
    action: "Config",
    entityType: "Member",
    entityLabel: `Mengundang ${displayName} (${email}) sebagai ${parsed.data.role}`,
    afterData: { email, role: parsed.data.role },
  });

  return NextResponse.json({ id: memId }, { status: 201 });
}
