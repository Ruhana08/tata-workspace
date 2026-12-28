import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb, newId, nowIso } from "@/lib/server/db";

const schema = z.object({
  category: z.string().min(2).max(80),
  subject: z.string().min(3, "Subjek minimal 3 karakter.").max(150),
  message: z.string().min(5, "Detail pesan minimal 5 karakter.").max(2000),
});

export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Laporan tidak valid." }, { status: 400 });
  }

  const db = getDb();
  const id = newId("rep");
  const ts = nowIso();
  await db.prepare(
    `INSERT INTO support_reports (id, user_id, author_name, category, subject, message, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'Baru', ?, ?)`
  ).run(id, auth.user.id, auth.user.fullName, parsed.data.category, parsed.data.subject.trim(), parsed.data.message.trim(), ts, ts);

  return NextResponse.json({ id }, { status: 201 });
}
