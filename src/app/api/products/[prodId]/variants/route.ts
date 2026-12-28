import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb, newId } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";

const varSchema = z.object({
  name: z.string().min(1, "Nama varian wajib diisi.").max(80),
  sku: z.string().max(40).optional().default(""),
  costAdjustment: z.number().optional().default(0),
  priceAdjustment: z.number().optional().default(0),
  stock: z.number().int().min(0).nullable().optional(),
});

export async function POST(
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
  const parsed = varSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Data varian tidak valid." }, { status: 400 });
  }

  const maxOrder = await db.prepare("SELECT COALESCE(MAX(sort_order), -1) as m FROM product_variants WHERE product_id = ?").get(prodId) as { m: number };
  const varId = newId("var");

  await db.prepare(
    `INSERT INTO product_variants (id, product_id, name, sku, cost_adjustment, price_adjustment, stock, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    varId,
    prodId,
    parsed.data.name.trim(),
    parsed.data.sku.trim(),
    parsed.data.costAdjustment,
    parsed.data.priceAdjustment,
    parsed.data.stock ?? null,
    maxOrder.m + 1
  );

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: String(prod.subproject_id),
    actor: auth.user,
    action: "Create",
    entityType: "Variant",
    entityLabel: `Menambahkan varian "${parsed.data.name.trim()}" pada ${prod.name}`,
  });

  return NextResponse.json({ id: varId }, { status: 201 });
}
