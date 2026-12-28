import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb, nowIso } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";

const patchSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(400).optional(),
  costPrice: z.number().min(0).optional(),
  resellerPrice: z.number().min(0).optional(),
  basePrice: z.number().min(0).optional(),
  attributes: z.array(z.object({ key: z.string(), value: z.string() })).optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ prodId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { prodId } = await params;

  const db = getDb();
  const prod = await db.prepare("SELECT * FROM products WHERE id = ?").get(prodId) as Record<string, unknown> | undefined;
  if (!prod) return notFoundResponse("Produk tidak ditemukan.");

  const ctx = await resolveSubprojectAccess(auth.user, String(prod.subproject_id));
  if (!ctx || !ctx.access.canManage) return denyResponse();

  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Input tidak valid." }, { status: 400 });
  }

  const oldCost = Number(prod.cost_price ?? 0);
  const oldReseller = Number(prod.reseller_price ?? prod.base_price ?? 0);

  const nextName = parsed.data.name?.trim() ?? String(prod.name);
  const nextDesc = parsed.data.description?.trim() ?? String(prod.description ?? "");
  const nextCost = parsed.data.costPrice ?? oldCost;
  const nextReseller = parsed.data.resellerPrice ?? parsed.data.basePrice ?? oldReseller;
  const nextAttrs = parsed.data.attributes
    ? JSON.stringify(parsed.data.attributes.filter((a) => a.key.trim()))
    : String(prod.attributes_json ?? "[]");

  await db.prepare(
    "UPDATE products SET name = ?, description = ?, cost_price = ?, reseller_price = ?, base_price = ?, attributes_json = ?, updated_at = ? WHERE id = ?"
  ).run(nextName, nextDesc, nextCost, nextReseller, nextReseller, nextAttrs, nowIso(), prodId);

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: String(prod.subproject_id),
    actor: auth.user,
    action: "Update",
    entityType: "Product",
    entityLabel:
      nextCost !== oldCost || nextReseller !== oldReseller
        ? `Mengubah harga "${nextName}" (Awal: Rp ${oldCost.toLocaleString("id-ID")} → Rp ${nextCost.toLocaleString("id-ID")}, Reseller: Rp ${oldReseller.toLocaleString("id-ID")} → Rp ${nextReseller.toLocaleString("id-ID")})`
        : `Memperbarui produk "${nextName}"`,
    beforeData: { name: prod.name, costPrice: oldCost, resellerPrice: oldReseller },
    afterData: { name: nextName, costPrice: nextCost, resellerPrice: nextReseller },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ prodId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { prodId } = await params;

  const db = getDb();
  const prod = await db.prepare("SELECT * FROM products WHERE id = ?").get(prodId) as Record<string, unknown> | undefined;
  if (!prod) return notFoundResponse("Produk tidak ditemukan.");

  const ctx = await resolveSubprojectAccess(auth.user, String(prod.subproject_id));
  if (!ctx || !ctx.access.canManage) return denyResponse();

  await db.prepare("DELETE FROM products WHERE id = ?").run(prodId);

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: String(prod.subproject_id),
    actor: auth.user,
    action: "Delete",
    entityType: "Product",
    entityLabel: `Menghapus produk "${prod.name}"`,
  });

  return NextResponse.json({ ok: true });
}
