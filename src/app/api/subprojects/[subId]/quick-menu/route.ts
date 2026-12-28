import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { dbTransaction, newId, nowIso } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";
import { normalizeText } from "@/lib/server/menu-matcher";

const schema = z.object({
  menuName: z.string().min(1, "Nama menu wajib diisi.").max(120),
  variantName: z.string().max(80).optional().default(""),
  costPrice: z.number().min(0, "Harga awal tidak boleh negatif."),
  resellerPrice: z.number().min(0, "Harga reseller tidak boleh negatif."),
  aliasText: z.string().optional(),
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
  if (!ctx.access.canEditData) return denyResponse("Role Viewer tidak dapat menambah menu.");

  const body = await req.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Input menu tidak valid." }, { status: 400 });
  }

  const { menuName, variantName, costPrice, resellerPrice, aliasText } = parsed.data;
  const cleanName = menuName.trim();
  const cleanVar = variantName.trim();

  const created = await dbTransaction(async (db) => {
    const ts = nowIso();
    // Reuse existing product if exact name matches and we're adding a variant
    let prodRow = await db
      .prepare("SELECT id, cost_price, reseller_price FROM products WHERE subproject_id = ? AND LOWER(name) = LOWER(?) LIMIT 1")
      .get(subId, cleanName) as { id: string; cost_price: number; reseller_price: number } | undefined;

    let prodId: string;
    if (!prodRow) {
      prodId = newId("prod");
      const maxOrder = await db
        .prepare("SELECT COALESCE(MAX(sort_order), -1) as m FROM products WHERE subproject_id = ?")
        .get(subId) as { m: number };
      await db.prepare(
        `INSERT INTO products (id, subproject_id, name, description, cost_price, reseller_price, base_price, attributes_json, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, '', ?, ?, ?, '[]', ?, ?, ?)`
      ).run(prodId, subId, cleanName, costPrice, resellerPrice, resellerPrice, Number(maxOrder.m) + 1, ts, ts);
      prodRow = { id: prodId, cost_price: costPrice, reseller_price: resellerPrice };
    } else {
      prodId = prodRow.id;
    }

    let varId: string | null = null;
    if (cleanVar) {
      varId = newId("var");
      const maxVar = await db
        .prepare("SELECT COALESCE(MAX(sort_order), -1) as m FROM product_variants WHERE product_id = ?")
        .get(prodId) as { m: number };
      await db.prepare(
        `INSERT INTO product_variants (id, product_id, name, sku, cost_adjustment, price_adjustment, stock, sort_order)
         VALUES (?, ?, ?, '', ?, ?, NULL, ?)`
      ).run(
        varId,
        prodId,
        cleanVar,
        costPrice - prodRow.cost_price,
        resellerPrice - prodRow.reseller_price,
        Number(maxVar.m) + 1
      );
    }

    if (aliasText) {
      const norm = normalizeText(aliasText);
      if (norm) {
        await db.prepare(
          `INSERT INTO menu_aliases (id, project_id, alias_text, menu_type, menu_id, menu_name, variant_id, variant_name, created_at)
           VALUES (?, ?, ?, 'product', ?, ?, ?, ?, ?)
           ON CONFLICT(project_id, alias_text) DO UPDATE SET
             menu_type = excluded.menu_type, menu_id = excluded.menu_id, menu_name = excluded.menu_name,
             variant_id = excluded.variant_id, variant_name = excluded.variant_name`
        ).run(newId("ali"), ctx.access.id, norm, prodId, cleanName, varId, cleanVar || null, ts);
      }
    }

    await logActivity({
      projectId: ctx.access.id,
      subprojectId: subId,
      actor: auth.user,
      action: "Create",
      entityType: "Product",
      entityLabel: `Tambah cepat menu "${cleanName}${cleanVar ? ` — ${cleanVar}` : ""}" (Awal Rp ${costPrice.toLocaleString("id-ID")}, Reseller Rp ${resellerPrice.toLocaleString("id-ID")})`,
    }, db);

    return {
      catalogKey: `product:${prodId}:${varId ?? ""}`,
      menuType: "product" as const,
      menuId: prodId,
      menuName: cleanName,
      variantId: varId,
      variantName: cleanVar || null,
      displayLabel: cleanVar ? `${cleanName} — ${cleanVar}` : cleanName,
      unitCost: costPrice,
      unitPrice: resellerPrice,
    };
  });

  return NextResponse.json({ item: created }, { status: 201 });
}
