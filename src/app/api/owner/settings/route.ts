import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePlatformOwner } from "@/lib/server/auth";
import { dbTransaction, nowIso } from "@/lib/server/db";

const settingsSchema = z.object({
  platform_name: z.string().min(2).max(120).optional(),
  max_upload_mb: z.string().optional(),
  allow_auto_account: z.enum(["true", "false"]).optional(),
  maintenance_note: z.string().max(400).optional(),
});

export async function PATCH(req: Request) {
  const auth = await requirePlatformOwner();
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Pengaturan tidak valid." }, { status: 400 });

  await dbTransaction(async (db) => {
    const stmt = db.prepare(
      `INSERT INTO platform_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    );
    const ts = nowIso();
    for (const [k, v] of Object.entries(parsed.data)) {
      if (v !== undefined) await stmt.run(k, String(v), ts);
    }
  });

  return NextResponse.json({ ok: true });
}
