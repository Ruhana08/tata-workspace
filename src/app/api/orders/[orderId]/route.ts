import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb, nowIso } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";

const patchSchema = z.object({
  buyerName: z.string().min(1).max(120).optional(),
  phone: z.string().max(30).optional(),
  menuName: z.string().min(1).max(120).optional(),
  variantName: z.string().nullable().optional(),
  qty: z.number().int().min(1).optional(),
  unitCost: z.number().min(0).optional(),
  unitPrice: z.number().min(0).optional(),
  statusId: z.string().nullable().optional(),
  note: z.string().max(400).optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ orderId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { orderId } = await params;

  const db = getDb();
  const row = await db.prepare("SELECT * FROM order_items WHERE id = ?").get(orderId) as Record<string, unknown> | undefined;
  if (!row) return notFoundResponse("Pesanan tidak ditemukan.");

  const ctx = await resolveSubprojectAccess(auth.user, String(row.subproject_id));
  if (!ctx || !ctx.access.canEditData) return denyResponse("Role Viewer hanya dapat melihat data.");

  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Input tidak valid." }, { status: 400 });

  const nextBuyer = parsed.data.buyerName?.trim() ?? String(row.buyer_name);
  const nextPhone = parsed.data.phone?.trim() ?? String(row.phone ?? "");
  const nextMenu = parsed.data.menuName?.trim() ?? String(row.menu_name);
  const nextVar = parsed.data.variantName !== undefined ? parsed.data.variantName : (row.variant_name as string | null);
  const nextQty = parsed.data.qty ?? Number(row.qty);
  const nextCost = parsed.data.unitCost ?? Number(row.unit_cost);
  const nextPrice = parsed.data.unitPrice ?? Number(row.unit_price);
  const nextStatus = parsed.data.statusId !== undefined ? parsed.data.statusId : (row.status_id as string | null);
  const nextNote = parsed.data.note?.trim() ?? String(row.note ?? "");

  await db.prepare(
    `UPDATE order_items
     SET buyer_name = ?, phone = ?, menu_name = ?, variant_name = ?, qty = ?, unit_cost = ?, unit_price = ?, status_id = ?, note = ?, updated_by_id = ?, updated_by_name = ?, updated_at = ?
     WHERE id = ?`
  ).run(nextBuyer, nextPhone, nextMenu, nextVar, nextQty, nextCost, nextPrice, nextStatus, nextNote, auth.user.id, auth.user.fullName, nowIso(), orderId);

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: String(row.subproject_id),
    actor: auth.user,
    action: "Update",
    entityType: "Order",
    entityLabel: `Memperbarui pesanan "${nextBuyer}" (${nextQty}× ${nextMenu})`,
    beforeData: { qty: row.qty, unitCost: row.unit_cost, unitPrice: row.unit_price, statusId: row.status_id },
    afterData: { qty: nextQty, unitCost: nextCost, unitPrice: nextPrice, statusId: nextStatus },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ orderId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { orderId } = await params;

  const db = getDb();
  const row = await db.prepare("SELECT * FROM order_items WHERE id = ?").get(orderId) as Record<string, unknown> | undefined;
  if (!row) return notFoundResponse("Pesanan tidak ditemukan.");

  const ctx = await resolveSubprojectAccess(auth.user, String(row.subproject_id));
  if (!ctx || !ctx.access.canEditData) return denyResponse("Role Viewer hanya dapat melihat data.");

  await db.prepare("DELETE FROM order_items WHERE id = ?").run(orderId);
  await logActivity({
    projectId: ctx.access.id,
    subprojectId: String(row.subproject_id),
    actor: auth.user,
    action: "Delete",
    entityType: "Order",
    entityLabel: `Menghapus pesanan "${row.buyer_name}" (${row.qty}× ${row.menu_name})`,
  });

  return NextResponse.json({ ok: true });
}
