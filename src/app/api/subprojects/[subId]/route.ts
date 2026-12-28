import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb, nowIso, safeJsonParse } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";

const patchSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  description: z.string().max(600).optional(),
  status: z.enum(["Draft", "Open", "Closed", "Completed"]).optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  modalAmount: z.number().nullable().optional(),
});

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ subId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { subId } = await params;

  const ctx = await resolveSubprojectAccess(auth.user, subId);
  if (!ctx) return notFoundResponse("Subproject tidak ditemukan.");
  if (!ctx.access.canRead) return denyResponse();

  const db = getDb();
  const [s, products, variants, bundles, tables, columns, statuses] = await Promise.all([
    db.prepare("SELECT * FROM subprojects WHERE id = ?").get<Record<string, unknown>>(subId),
    db
      .prepare("SELECT * FROM products WHERE subproject_id = ? ORDER BY sort_order ASC, created_at ASC")
      .all<Record<string, unknown>>(subId),
    db
      .prepare(
        `SELECT v.* FROM product_variants v
         JOIN products p ON p.id = v.product_id
         WHERE p.subproject_id = ?
         ORDER BY v.sort_order ASC`
      )
      .all<Record<string, unknown>>(subId),
    db
      .prepare("SELECT * FROM bundles WHERE subproject_id = ? ORDER BY created_at ASC")
      .all<Record<string, unknown>>(subId),
    db
      .prepare(
        `SELECT ct.*, (SELECT COUNT(*) FROM table_records tr WHERE tr.table_id = ct.id) AS record_count
         FROM custom_tables ct
         WHERE ct.subproject_id = ?
         ORDER BY ct.created_at ASC`
      )
      .all<Record<string, unknown>>(subId),
    db
      .prepare(
        `SELECT tc.* FROM table_columns tc
         JOIN custom_tables ct ON ct.id = tc.table_id
         WHERE ct.subproject_id = ?
         ORDER BY tc.sort_order ASC`
      )
      .all<Record<string, unknown>>(subId),
    db
      .prepare("SELECT * FROM subproject_statuses WHERE subproject_id = ? ORDER BY sort_order ASC")
      .all<Record<string, unknown>>(subId),
  ]);
  if (!s) return notFoundResponse("Subproject tidak ditemukan.");

  const variantsByProduct = new Map<string, Record<string, unknown>[]>();
  for (const v of variants) {
    const pid = String(v.product_id);
    if (!variantsByProduct.has(pid)) variantsByProduct.set(pid, []);
    variantsByProduct.get(pid)!.push(v);
  }

  const colsByTable = new Map<string, Record<string, unknown>[]>();
  for (const c of columns) {
    const tid = String(c.table_id);
    if (!colsByTable.has(tid)) colsByTable.set(tid, []);
    colsByTable.get(tid)!.push(c);
  }

  return NextResponse.json({
    project: {
      id: ctx.access.id,
      name: ctx.access.name,
      visibility: ctx.access.visibility,
      role: ctx.access.role,
      canEditData: ctx.access.canEditData,
      canManage: ctx.access.canManage,
    },
    subproject: {
      id: String(s.id),
      projectId: String(s.project_id),
      name: String(s.name),
      description: String(s.description ?? ""),
      status: String(s.status),
      startDate: s.start_date ? String(s.start_date) : null,
      endDate: s.end_date ? String(s.end_date) : null,
      modalAmount: s.modal_amount !== null ? Number(s.modal_amount) : null,
      createdAt: String(s.created_at),
      updatedAt: String(s.updated_at),
    },
    statuses: statuses.map((st) => ({
      id: String(st.id),
      subprojectId: String(st.subproject_id),
      label: String(st.label),
      color: String(st.color),
      sortOrder: Number(st.sort_order ?? 0),
      isDefault: Boolean(st.is_default),
      paymentBucket: (st.payment_bucket as "paid" | "unpaid" | "ignored") ?? "unpaid",
    })),
    products: products.map((p) => ({
      id: String(p.id),
      subprojectId: String(p.subproject_id),
      name: String(p.name),
      description: String(p.description ?? ""),
      costPrice: Number(p.cost_price ?? 0),
      resellerPrice: Number(p.reseller_price ?? p.base_price ?? 0),
      basePrice: Number(p.reseller_price ?? p.base_price ?? 0),
      attributes: safeJsonParse(p.attributes_json, []),
      sortOrder: Number(p.sort_order ?? 0),
      variants: (variantsByProduct.get(String(p.id)) ?? []).map((v) => ({
        id: String(v.id),
        productId: String(v.product_id),
        name: String(v.name),
        sku: String(v.sku ?? ""),
        costAdjustment: Number(v.cost_adjustment ?? 0),
        priceAdjustment: Number(v.price_adjustment ?? 0),
        stock: v.stock !== null ? Number(v.stock) : null,
        sortOrder: Number(v.sort_order ?? 0),
      })),
    })),
    bundles: bundles.map((b) => ({
      id: String(b.id),
      subprojectId: String(b.subproject_id),
      name: String(b.name),
      description: String(b.description ?? ""),
      costPrice: Number(b.cost_price ?? 0),
      price: Number(b.price ?? 0),
      items: safeJsonParse(b.items_json, []),
    })),
    tables: tables.map((t) => ({
      id: String(t.id),
      subprojectId: String(t.subproject_id),
      name: String(t.name),
      description: String(t.description ?? ""),
      recordCount: Number(t.record_count ?? 0),
      createdAt: String(t.created_at),
      updatedAt: String(t.updated_at),
      columns: (colsByTable.get(String(t.id)) ?? []).map((c) => ({
        id: String(c.id),
        tableId: String(c.table_id),
        colKey: String(c.col_key),
        label: String(c.label),
        dataType: String(c.data_type),
        isRequired: Boolean(c.is_required),
        options: safeJsonParse(c.options_json, []),
        isHidden: Boolean(c.is_hidden),
        isMobilePrimary: Boolean(c.is_mobile_primary),
        sortOrder: Number(c.sort_order ?? 0),
      })),
    })),
  });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ subId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { subId } = await params;

  const ctx = await resolveSubprojectAccess(auth.user, subId);
  if (!ctx) return notFoundResponse();
  if (!ctx.access.canManage) return denyResponse("Hanya Project Owner yang dapat mengubah pengaturan subproject.");

  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Input tidak valid." }, { status: 400 });
  }

  const db = getDb();
  const current = await db.prepare("SELECT * FROM subprojects WHERE id = ?").get(subId) as Record<string, unknown>;

  const nextName = parsed.data.name?.trim() ?? String(current.name);
  const nextDesc = parsed.data.description?.trim() ?? String(current.description ?? "");
  const nextStatus = parsed.data.status ?? String(current.status);
  const nextStart = parsed.data.startDate !== undefined ? parsed.data.startDate : (current.start_date as string | null);
  const nextEnd = parsed.data.endDate !== undefined ? parsed.data.endDate : (current.end_date as string | null);
  const nextModal = parsed.data.modalAmount !== undefined ? parsed.data.modalAmount : (current.modal_amount as number | null);

  await db.prepare(
    `UPDATE subprojects SET name = ?, description = ?, status = ?, start_date = ?, end_date = ?, modal_amount = ?, updated_at = ?
     WHERE id = ?`
  ).run(nextName, nextDesc, nextStatus, nextStart, nextEnd, nextModal, nowIso(), subId);

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: subId,
    actor: auth.user,
    action: "Update",
    entityType: "Subproject",
    entityLabel: `Memperbarui subproject "${nextName}" (${nextStatus})`,
    beforeData: { name: current.name, status: current.status, modalAmount: current.modal_amount },
    afterData: { name: nextName, status: nextStatus, modalAmount: nextModal },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ subId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { subId } = await params;

  const ctx = await resolveSubprojectAccess(auth.user, subId);
  if (!ctx) return notFoundResponse();
  if (!ctx.access.canManage) return denyResponse("Hanya Project Owner yang dapat menghapus subproject.");

  const db = getDb();
  await db.prepare("DELETE FROM subprojects WHERE id = ?").run(subId);

  await logActivity({
    projectId: ctx.access.id,
    actor: auth.user,
    action: "Delete",
    entityType: "Subproject",
    entityLabel: `Menghapus subproject "${ctx.subproject.name}"`,
  });

  return NextResponse.json({ ok: true });
}
