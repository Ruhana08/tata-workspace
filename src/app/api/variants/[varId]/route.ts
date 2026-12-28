import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";

const patchSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  sku: z.string().max(40).optional(),
  costAdjustment: z.number().optional(),
  priceAdjustment: z.number().optional(),
  stock: z.number().int().min(0).nullable().optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ varId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { varId } = await params;

  const db = getDb();
  const v = await db
    .prepare(
      `SELECT pv.*, p.subproject_id, p.name AS product_name
       FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       WHERE pv.id = ?`
    )
    .get(varId) as Record<string, unknown> | undefined;
  if (!v) return notFoundResponse("Varian tidak ditemukan.");

  const ctx = await resolveSubprojectAccess(auth.user, String(v.subproject_id));
  if (!ctx || !ctx.access.canManage) return denyResponse();

  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Input tidak valid." }, { status: 400 });

  await db.prepare(
    "UPDATE product_variants SET name = ?, sku = ?, cost_adjustment = ?, price_adjustment = ?, stock = ? WHERE id = ?"
  ).run(
    parsed.data.name?.trim() ?? String(v.name),
    parsed.data.sku?.trim() ?? String(v.sku ?? ""),
    parsed.data.costAdjustment ?? Number(v.cost_adjustment ?? 0),
    parsed.data.priceAdjustment ?? Number(v.price_adjustment ?? 0),
    parsed.data.stock !== undefined ? parsed.data.stock : (v.stock as number | null),
    varId
  );

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: String(v.subproject_id),
    actor: auth.user,
    action: "Update",
    entityType: "Variant",
    entityLabel: `Memperbarui varian "${parsed.data.name?.trim() ?? v.name}" pada ${v.product_name}`,
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ varId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { varId } = await params;

  const db = getDb();
  const v = await db
    .prepare(
      `SELECT pv.*, p.subproject_id, p.name AS product_name
       FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       WHERE pv.id = ?`
    )
    .get(varId) as Record<string, unknown> | undefined;
  if (!v) return notFoundResponse("Varian tidak ditemukan.");

  const ctx = await resolveSubprojectAccess(auth.user, String(v.subproject_id));
  if (!ctx || !ctx.access.canManage) return denyResponse();

  await db.prepare("DELETE FROM product_variants WHERE id = ?").run(varId);
  await logActivity({
    projectId: ctx.access.id,
    subprojectId: String(v.subproject_id),
    actor: auth.user,
    action: "Delete",
    entityType: "Variant",
    entityLabel: `Menghapus varian "${v.name}" dari ${v.product_name}`,
  });
  return NextResponse.json({ ok: true });
}
