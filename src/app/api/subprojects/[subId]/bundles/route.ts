import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb, newId, nowIso } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";

const bundleSchema = z.object({
  name: z.string().min(1, "Nama bundle wajib diisi.").max(120),
  description: z.string().max(400).optional().default(""),
  costPrice: z.number().min(0, "Harga awal tidak boleh negatif.").optional().default(0),
  price: z.number().min(0, "Harga reseller tidak boleh negatif."),
  items: z.array(
    z.object({
      productId: z.string(),
      productName: z.string(),
      variantId: z.string().nullable().optional(),
      variantName: z.string().nullable().optional(),
      qty: z.number().int().min(1),
    })
  ).min(1, "Bundle harus memiliki minimal 1 item produk."),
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
  if (!ctx.access.canManage) return denyResponse("Hanya Project Owner yang dapat mengelola bundle.");

  const body = await req.json();
  const parsed = bundleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Data bundle tidak valid." }, { status: 400 });
  }

  const db = getDb();
  const bundleId = newId("bnd");
  const ts = nowIso();
  await db.prepare(
    `INSERT INTO bundles (id, subproject_id, name, description, cost_price, price, items_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    bundleId,
    subId,
    parsed.data.name.trim(),
    parsed.data.description.trim(),
    parsed.data.costPrice,
    parsed.data.price,
    JSON.stringify(parsed.data.items),
    ts,
    ts
  );

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: subId,
    actor: auth.user,
    action: "Create",
    entityType: "Bundle",
    entityLabel: `Membuat bundle "${parsed.data.name.trim()}" (Awal: Rp ${parsed.data.costPrice.toLocaleString("id-ID")}, Reseller: Rp ${parsed.data.price.toLocaleString("id-ID")})`,
    afterData: { name: parsed.data.name.trim(), costPrice: parsed.data.costPrice, price: parsed.data.price },
  });

  return NextResponse.json({ id: bundleId }, { status: 201 });
}
