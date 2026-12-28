import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb, newId } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";

const createSchema = z.object({
  label: z.string().min(1, "Nama status wajib diisi.").max(50),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Format warna harus HEX (mis. #4C2A89)."),
  isDefault: z.boolean().optional().default(false),
  paymentBucket: z.enum(["paid", "unpaid", "ignored"]).optional().default("unpaid"),
});

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ subId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { subId } = await params;

  const ctx = await resolveSubprojectAccess(auth.user, subId);
  if (!ctx) return notFoundResponse();
  if (!ctx.access.canRead) return denyResponse();

  const db = getDb();
  const rows = await db
    .prepare("SELECT * FROM subproject_statuses WHERE subproject_id = ? ORDER BY sort_order ASC")
    .all(subId) as Record<string, unknown>[];

  return NextResponse.json({
    statuses: rows.map((r) => ({
      id: String(r.id),
      subprojectId: String(r.subproject_id),
      label: String(r.label),
      color: String(r.color),
      sortOrder: Number(r.sort_order ?? 0),
      isDefault: Boolean(r.is_default),
      paymentBucket: (r.payment_bucket as "paid" | "unpaid" | "ignored") ?? "unpaid",
    })),
  });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ subId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { subId } = await params;

  const ctx = await resolveSubprojectAccess(auth.user, subId);
  if (!ctx) return notFoundResponse();
  if (!ctx.access.canManage) return denyResponse("Hanya Project Owner yang dapat mengelola status.");

  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Data status tidak valid." }, { status: 400 });
  }

  const db = getDb();
  if (parsed.data.isDefault) {
    await db.prepare("UPDATE subproject_statuses SET is_default = 0 WHERE subproject_id = ?").run(subId);
  }
  const maxOrder = await db
    .prepare("SELECT COALESCE(MAX(sort_order), -1) as m FROM subproject_statuses WHERE subproject_id = ?")
    .get(subId) as { m: number };
  const id = newId("sts");

  await db.prepare(
    `INSERT INTO subproject_statuses (id, subproject_id, label, color, sort_order, is_default, payment_bucket)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    subId,
    parsed.data.label.trim(),
    parsed.data.color.toUpperCase(),
    maxOrder.m + 1,
    parsed.data.isDefault ? 1 : 0,
    parsed.data.paymentBucket
  );

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: subId,
    actor: auth.user,
    action: "Config",
    entityType: "Status",
    entityLabel: `Menambahkan status "${parsed.data.label.trim()}" (${parsed.data.color.toUpperCase()}, ${parsed.data.paymentBucket})`,
  });

  return NextResponse.json({ id }, { status: 201 });
}
