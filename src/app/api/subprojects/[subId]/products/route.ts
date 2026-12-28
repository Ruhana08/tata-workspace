import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb, newId, nowIso } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";

const productSchema = z.object({
  name: z.string().min(1, "Nama produk wajib diisi.").max(120),
  description: z.string().max(400).optional().default(""),
  costPrice: z.number().min(0, "Harga awal tidak boleh negatif.").optional().default(0),
  resellerPrice: z.number().min(0, "Harga reseller tidak boleh negatif.").optional(),
  basePrice: z.number().min(0, "Harga tidak boleh negatif.").optional(),
  attributes: z.array(z.object({ key: z.string(), value: z.string() })).optional().default([]),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ subId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { subId } = await params;

  const ctx = await resolveSubprojectAccess(auth.user, subId);
  if (!ctx) return notFoundResponse();
  if (!ctx.access.canManage) return denyResponse("Hanya Project Owner yang dapat menambah produk.");

  const body = await req.json();
  const parsed = productSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Data produk tidak valid." }, { status: 400 });
  }

  const costPrice = parsed.data.costPrice ?? 0;
  const resellerPrice = parsed.data.resellerPrice ?? parsed.data.basePrice ?? 0;

  const db = getDb();
  const maxOrder = await db.prepare("SELECT COALESCE(MAX(sort_order), -1) as m FROM products WHERE subproject_id = ?").get(subId) as { m: number };
  const prodId = newId("prod");
  const ts = nowIso();

  await db.prepare(
    `INSERT INTO products (id, subproject_id, name, description, cost_price, reseller_price, base_price, attributes_json, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    prodId,
    subId,
    parsed.data.name.trim(),
    parsed.data.description.trim(),
    costPrice,
    resellerPrice,
    resellerPrice,
    JSON.stringify(parsed.data.attributes.filter((a) => a.key.trim())),
    maxOrder.m + 1,
    ts,
    ts
  );

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: subId,
    actor: auth.user,
    action: "Create",
    entityType: "Product",
    entityLabel: `Menambahkan produk "${parsed.data.name.trim()}" (Awal: Rp ${costPrice.toLocaleString("id-ID")}, Reseller: Rp ${resellerPrice.toLocaleString("id-ID")})`,
    afterData: { name: parsed.data.name.trim(), costPrice, resellerPrice },
  });

  return NextResponse.json({ id: prodId }, { status: 201 });
}
