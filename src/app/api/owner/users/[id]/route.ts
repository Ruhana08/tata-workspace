import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePlatformOwner } from "@/lib/server/auth";
import { getDb, nowIso } from "@/lib/server/db";

const userPatch = z.object({ isActive: z.boolean() });

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requirePlatformOwner();
  if (auth.error) return auth.error;
  const { id } = await params;

  if (id === auth.user.id) {
    return NextResponse.json({ error: "Tidak dapat menonaktifkan akun sendiri." }, { status: 400 });
  }

  const body = await req.json();
  const parsed = userPatch.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Input tidak valid." }, { status: 400 });

  const db = getDb();
  await db.prepare("UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?").run(
    parsed.data.isActive ? 1 : 0,
    nowIso(),
    id
  );
  if (!parsed.data.isActive) {
    await db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
  }
  return NextResponse.json({ ok: true });
}
