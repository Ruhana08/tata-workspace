import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { dbTransaction, newId, nowIso } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";
import { normalizeText } from "@/lib/server/menu-matcher";

const itemSchema = z.object({
  buyerName: z.string().min(1),
  phone: z.string().optional().default(""),
  rawText: z.string().optional().default(""),
  menuType: z.enum(["product", "bundle", "custom"]),
  menuId: z.string().nullable().optional(),
  menuName: z.string().min(1),
  variantId: z.string().nullable().optional(),
  variantName: z.string().nullable().optional(),
  qty: z.number().int().min(1),
  unitCost: z.number().min(0),
  unitPrice: z.number().min(0),
  note: z.string().optional().default(""),
  saveAlias: z.boolean().optional().default(true),
  matchedOrderId: z.string().nullable().optional(),
});

const commitSchema = z.object({
  sourceLabel: z.string().min(1),
  statusId: z.string().nullable().optional(),
  importMode: z.enum(["insert", "upsert"]).optional().default("insert"),
  updateMenuOnMatch: z.boolean().optional().default(false),
  items: z.array(itemSchema).min(1, "Pilih minimal 1 pesanan untuk disimpan."),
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
  if (!ctx.access.canEditData) return denyResponse("Role Viewer tidak dapat mengimpor pesanan.");

  const body = await req.json();
  const parsed = commitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Data impor tidak valid." }, { status: 400 });
  }

  const { sourceLabel, statusId, importMode, updateMenuOnMatch, items } = parsed.data;

  const summary = await dbTransaction(async (db) => {
    let targetStatus = statusId ?? null;
    if (!targetStatus) {
      const def = await db
        .prepare("SELECT id FROM subproject_statuses WHERE subproject_id = ? AND is_default = 1 LIMIT 1")
        .get<{ id: string }>(subId);
      targetStatus = def?.id ?? null;
    }

    const insOrder = db.prepare(
      `INSERT INTO order_items (id, subproject_id, buyer_name, phone, menu_type, menu_id, menu_name, variant_id, variant_name, qty, unit_cost, unit_price, status_id, note, updated_by_id, updated_by_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const updStatusOnly = db.prepare(
      `UPDATE order_items
       SET status_id = ?,
           phone = CASE WHEN ? <> '' THEN ? ELSE phone END,
           note = CASE WHEN ? <> '' THEN ? ELSE note END,
           updated_by_id = ?,
           updated_by_name = ?,
           updated_at = ?
       WHERE id = ? AND subproject_id = ?`
    );
    const updFull = db.prepare(
      `UPDATE order_items
       SET status_id = ?,
           phone = CASE WHEN ? <> '' THEN ? ELSE phone END,
           note = CASE WHEN ? <> '' THEN ? ELSE note END,
           menu_type = ?,
           menu_id = ?,
           menu_name = ?,
           variant_id = ?,
           variant_name = ?,
           qty = ?,
           unit_cost = ?,
           unit_price = ?,
           updated_by_id = ?,
           updated_by_name = ?,
           updated_at = ?
       WHERE id = ? AND subproject_id = ?`
    );
    const insAlias = db.prepare(
      `INSERT INTO menu_aliases (id, project_id, alias_text, menu_type, menu_id, menu_name, variant_id, variant_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(project_id, alias_text) DO UPDATE SET
         menu_type = excluded.menu_type, menu_id = excluded.menu_id, menu_name = excluded.menu_name,
         variant_id = excluded.variant_id, variant_name = excluded.variant_name`
    );

    const ts = nowIso();
    let inserted = 0;
    let updated = 0;
    let aliasesSaved = 0;
    let totalProfit = 0;

    for (const it of items) {
      // Anti-duplicate UPDATE path when importMode === "upsert" and linked to an existing order
      if (importMode === "upsert" && it.matchedOrderId) {
        const phoneClean = it.phone.trim();
        const noteClean = it.note.trim();
        const res = updateMenuOnMatch
          ? await updFull.run(
              targetStatus,
              phoneClean,
              phoneClean,
              noteClean,
              noteClean,
              it.menuType,
              it.menuId ?? null,
              it.menuName.trim(),
              it.variantId ?? null,
              it.variantName?.trim() || null,
              it.qty,
              it.unitCost,
              it.unitPrice,
              auth.user.id,
              auth.user.fullName,
              ts,
              it.matchedOrderId,
              subId
            )
          : await updStatusOnly.run(
              targetStatus,
              phoneClean,
              phoneClean,
              noteClean,
              noteClean,
              auth.user.id,
              auth.user.fullName,
              ts,
              it.matchedOrderId,
              subId
            );
        if (res.changes > 0) {
          updated++;
          continue;
        }
      }

      await insOrder.run(
        newId("ord"),
        subId,
        it.buyerName.trim(),
        it.phone.trim(),
        it.menuType,
        it.menuId ?? null,
        it.menuName.trim(),
        it.variantId ?? null,
        it.variantName?.trim() || null,
        it.qty,
        it.unitCost,
        it.unitPrice,
        targetStatus,
        it.note.trim(),
        auth.user.id,
        auth.user.fullName,
        ts,
        ts
      );
      inserted++;
      totalProfit += (it.unitPrice - it.unitCost) * it.qty;

      // Remember alias automatically only when matched from free text (not bulk/fixed override)
      if (it.saveAlias && it.rawText && (it.menuType === "product" || it.menuType === "bundle") && it.menuId) {
        const cleanAlias = normalizeText(
          it.rawText.replace(/^\d+\s*(?:x|×|pcs|box)?\s+/i, "").replace(/\s+(?:x|×)?\s*\d+\s*(?:pcs|box)?$/i, "")
        );
        const targetNorm = normalizeText(`${it.menuName} ${it.variantName ?? ""}`);
        if (cleanAlias && cleanAlias.length >= 2 && cleanAlias !== targetNorm) {
          await insAlias.run(
            newId("ali"),
            ctx.access.id,
            cleanAlias,
            it.menuType,
            it.menuId,
            it.menuName.trim(),
            it.variantId ?? null,
            it.variantName?.trim() || null,
            ts
          );
          aliasesSaved++;
        }
      }
    }

    const labelParts: string[] = [];
    if (updated > 0) labelParts.push(`memperbarui ${updated} pesanan lama (anti-duplikat)`);
    if (inserted > 0) labelParts.push(`menambah ${inserted} pesanan baru`);

    await logActivity(
      {
        projectId: ctx.access.id,
        subprojectId: subId,
        actor: auth.user,
        action: updated > 0 && inserted === 0 ? "Update" : "Import",
        entityType: "Order",
        entityLabel: `Impor "${sourceLabel}": ${labelParts.join(" & ") || "0 perubahan"}`,
        afterData: { sourceLabel, importMode, inserted, updated, aliasesSaved, totalProfit },
      },
      db
    );

    return { inserted, updated, aliasesSaved, totalProfit };
  });

  return NextResponse.json(summary, { status: 201 });
}
