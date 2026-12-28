import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { dbTransaction, newId, nowIso } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";
import { normalizeText } from "@/lib/server/menu-matcher";

const bulkSchema = z.object({
  orderIds: z.array(z.string()).min(1, "Pilih minimal 1 pesanan."),
  action: z.enum(["set_status", "set_menu", "delete"]),
  statusId: z.string().nullable().optional(),
  menu: z
    .object({
      menuType: z.enum(["product", "bundle", "custom"]),
      menuId: z.string().nullable().optional(),
      menuName: z.string().min(1, "Nama menu wajib diisi.").max(120),
      variantId: z.string().nullable().optional(),
      variantName: z.string().nullable().optional(),
      unitCost: z.number().min(0, "Harga awal tidak boleh negatif."),
      unitPrice: z.number().min(0, "Harga reseller tidak boleh negatif."),
      qty: z.number().int().min(1).nullable().optional(), // null = keep each order's existing qty
      saveAlias: z.boolean().optional().default(true),
    })
    .optional(),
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
  if (!ctx.access.canEditData) return denyResponse("Role Viewer tidak dapat mengubah data secara massal.");

  const body = await req.json();
  const parsed = bulkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Permintaan massal tidak valid." }, { status: 400 });
  }

  const { orderIds, action, statusId, menu } = parsed.data;
  let affected = 0;
  let aliasesSaved = 0;

  await dbTransaction(async (db) => {
    const ts = nowIso();

    if (action === "set_status") {
      const sts = statusId
        ? (await db.prepare("SELECT label FROM subproject_statuses WHERE id = ? AND subproject_id = ?").get(statusId, subId) as { label: string } | undefined)
        : undefined;
      if (statusId && !sts) {
        throw new Error("Status tujuan tidak ditemukan.");
      }

      const stmt = db.prepare(
        "UPDATE order_items SET status_id = ?, updated_by_id = ?, updated_by_name = ?, updated_at = ? WHERE id = ? AND subproject_id = ?"
      );
      for (const oid of orderIds) {
        const res = await stmt.run(statusId ?? null, auth.user.id, auth.user.fullName, ts, oid, subId);
        affected += Number(res.changes ?? 0);
      }

      await logActivity({
        projectId: ctx.access.id,
        subprojectId: subId,
        actor: auth.user,
        action: "Update",
        entityType: "Order",
        entityLabel: `Mengubah status ${affected} pesanan sekaligus → ${sts?.label ?? "Tanpa Status"}`,
        afterData: { count: affected, statusId, statusLabel: sts?.label ?? null },
      }, db);
    } else if (action === "set_menu") {
      if (!menu) throw new Error("Data menu tujuan wajib diisi.");

      const getOld = db.prepare(
        "SELECT menu_name, variant_name, qty FROM order_items WHERE id = ? AND subproject_id = ?"
      );
      const updStmt = db.prepare(
        `UPDATE order_items
         SET menu_type = ?, menu_id = ?, menu_name = ?, variant_id = ?, variant_name = ?,
             unit_cost = ?, unit_price = ?, qty = ?,
             updated_by_id = ?, updated_by_name = ?, updated_at = ?
         WHERE id = ? AND subproject_id = ?`
      );
      const insAlias = db.prepare(
        `INSERT INTO menu_aliases (id, project_id, alias_text, menu_type, menu_id, menu_name, variant_id, variant_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(project_id, alias_text) DO UPDATE SET
           menu_type = excluded.menu_type, menu_id = excluded.menu_id, menu_name = excluded.menu_name,
           variant_id = excluded.variant_id, variant_name = excluded.variant_name`
      );

      const savedAliasSet = new Set<string>();
      const targetNorm = normalizeText(`${menu.menuName} ${menu.variantName ?? ""}`);

      for (const oid of orderIds) {
        const oldRow = await getOld.get(oid, subId) as { menu_name: string; variant_name: string | null; qty: number } | undefined;
        if (!oldRow) continue;

        const nextQty = menu.qty !== undefined && menu.qty !== null ? menu.qty : Number(oldRow.qty ?? 1);
        const res = await updStmt.run(
          menu.menuType,
          menu.menuId ?? null,
          menu.menuName.trim(),
          menu.variantId ?? null,
          menu.variantName?.trim() || null,
          menu.unitCost,
          menu.unitPrice,
          nextQty,
          auth.user.id,
          auth.user.fullName,
          ts,
          oid,
          subId
        );
        affected += Number(res.changes ?? 0);

        if (menu.saveAlias && (menu.menuType === "product" || menu.menuType === "bundle") && menu.menuId) {
          const oldNorm = normalizeText(`${oldRow.menu_name} ${oldRow.variant_name ?? ""}`);
          if (oldNorm && oldNorm.length >= 2 && oldNorm !== targetNorm && !savedAliasSet.has(oldNorm)) {
            await insAlias.run(
              newId("ali"),
              ctx.access.id,
              oldNorm,
              menu.menuType,
              menu.menuId,
              menu.menuName.trim(),
              menu.variantId ?? null,
              menu.variantName?.trim() || null,
              ts
            );
            savedAliasSet.add(oldNorm);
            aliasesSaved++;
          }
        }
      }

      await logActivity({
        projectId: ctx.access.id,
        subprojectId: subId,
        actor: auth.user,
        action: "Update",
        entityType: "Order",
        entityLabel: `Mencocokkan ${affected} pesanan sekaligus → ${menu.menuName.trim()}${
          menu.variantName ? ` (${menu.variantName})` : ""
        } (Awal Rp ${menu.unitCost.toLocaleString("id-ID")}, Reseller Rp ${menu.unitPrice.toLocaleString("id-ID")})`,
        afterData: { count: affected, menuName: menu.menuName, unitCost: menu.unitCost, unitPrice: menu.unitPrice, aliasesSaved },
      }, db);
    } else if (action === "delete") {
      const stmt = db.prepare("DELETE FROM order_items WHERE id = ? AND subproject_id = ?");
      for (const oid of orderIds) {
        const res = await stmt.run(oid, subId);
        affected += Number(res.changes ?? 0);
      }

      await logActivity({
        projectId: ctx.access.id,
        subprojectId: subId,
        actor: auth.user,
        action: "Delete",
        entityType: "Order",
        entityLabel: `Menghapus ${affected} pesanan sekaligus via checklist`,
        afterData: { deletedCount: affected },
      }, db);
    }
  });

  return NextResponse.json({ ok: true, affected, aliasesSaved });
}
