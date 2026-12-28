import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb, newId, nowIso } from "@/lib/server/db";

const schema = z.object({
  rating: z.number().int().min(1, "Rating minimal 1.").max(5, "Rating maksimal 5."),
  comment: z.string().min(3, "Tuliskan ulasan minimal 3 karakter.").max(1000),
});

export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Ulasan tidak valid." }, { status: 400 });
  }

  const db = getDb();
  const id = newId("rev");
  await db.prepare(
    "INSERT INTO reviews (id, user_id, author_name, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(id, auth.user.id, auth.user.fullName, parsed.data.rating, parsed.data.comment.trim(), nowIso());

  return NextResponse.json({ id }, { status: 201 });
}
