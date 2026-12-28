import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";

const patchSchema = z.object({
  label: z.string().min(1).max(50).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  isDefault: z.boolean().optional(),
  paymentBucket: z.enum(["paid", "unpaid", "ignored"]).optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ statusId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { statusId } = await params;

  const db = getDb();
  const row = await db.prepare("SELECT * FROM subproject_statuses WHERE id = ?").get(statusId) as Record<string, unknown> | undefined;
  if (!row) return notFoundResponse("Status tidak ditemukan.");

  const ctx = await resolveSubprojectAccess(auth.user, String(row.subproject_id));
  if (!ctx || !ctx.access.canManage) return denyResponse();

  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Data status tidak valid." }, { status: 400 });

  if (parsed.data.isDefault) {
    await db.prepare("UPDATE subproject_statuses SET is_default = 0 WHERE subproject_id = ?").run(String(row.subproject_id));
  }

  const nextLabel = parsed.data.label?.trim() ?? String(row.label);
  const nextColor = parsed.data.color?.toUpperCase() ?? String(row.color);
  const nextDefault = parsed.data.isDefault !== undefined ? (parsed.data.isDefault ? 1 : 0) : Number(row.is_default);
  const nextBucket = parsed.data.paymentBucket ?? String(row.payment_bucket ?? "unpaid");

  await db.prepare(
    "UPDATE subproject_statuses SET label = ?, color = ?, is_default = ?, payment_bucket = ? WHERE id = ?"
  ).run(nextLabel, nextColor, nextDefault, nextBucket, statusId);

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: String(row.subproject_id),
    actor: auth.user,
    action: "Config",
    entityType: "Status",
    entityLabel: `Memperbarui status "${nextLabel}" (${nextColor}, ${nextBucket})`,
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ statusId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { statusId } = await params;

  const db = getDb();
  const row = await db.prepare("SELECT * FROM subproject_statuses WHERE id = ?").get(statusId) as Record<string, unknown> | undefined;
  if (!row) return notFoundResponse("Status tidak ditemukan.");

  const ctx = await resolveSubprojectAccess(auth.user, String(row.subproject_id));
  if (!ctx || !ctx.access.canManage) return denyResponse();

  await db.prepare("DELETE FROM subproject_statuses WHERE id = ?").run(statusId);
  await logActivity({
    projectId: ctx.access.id,
    subprojectId: String(row.subproject_id),
    actor: auth.user,
    action: "Delete",
    entityType: "Status",
    entityLabel: `Menghapus status "${row.label}"`,
  });

  return NextResponse.json({ ok: true });
}
