import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePlatformOwner } from "@/lib/server/auth";
import { getDb, nowIso } from "@/lib/server/db";

const reportPatch = z.object({ status: z.enum(["Baru", "Ditinjau", "Selesai"]) });

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requirePlatformOwner();
  if (auth.error) return auth.error;
  const { id } = await params;

  const body = await req.json();
  const parsed = reportPatch.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Status tidak valid." }, { status: 400 });

  const db = getDb();
  await db.prepare("UPDATE support_reports SET status = ?, updated_at = ? WHERE id = ?").run(
    parsed.data.status,
    nowIso(),
    id
  );
  return NextResponse.json({ ok: true });
}
