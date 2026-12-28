import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb, newId, nowIso } from "@/lib/server/db";
import { denyResponse, logActivity, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";
import { loadOrdersAndRekap } from "@/lib/server/orders";

const createOrderSchema = z.object({
  buyerName: z.string().min(1, "Nama pembeli wajib diisi.").max(120),
  phone: z.string().max(30).optional().default(""),
  menuType: z.enum(["product", "bundle", "custom"]),
  menuId: z.string().nullable().optional(),
  menuName: z.string().min(1, "Nama menu wajib diisi.").max(120),
  variantId: z.string().nullable().optional(),
  variantName: z.string().nullable().optional(),
  qty: z.number().int().min(1, "Jumlah minimal 1."),
  unitCost: z.number().min(0, "Harga awal tidak boleh negatif."),
  unitPrice: z.number().min(0, "Harga reseller tidak boleh negatif."),
  statusId: z.string().nullable().optional(),
  note: z.string().max(400).optional().default(""),
});

export async function GET(
  req: Request,
  { params }: { params: Promise<{ subId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { subId } = await params;

  const ctx = await resolveSubprojectAccess(auth.user, subId);
  if (!ctx) return notFoundResponse();
  if (!ctx.access.canRead) return denyResponse();

  const url = new URL(req.url);
  const q = url.searchParams.get("q") ?? "";
  const statusId = url.searchParams.get("statusId") ?? "ALL";

  return NextResponse.json(await loadOrdersAndRekap(subId, q, statusId));
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ subId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { subId } = await params;

  const ctx = await resolveSubprojectAccess(auth.user, subId);
  if (!ctx) return notFoundResponse();
  if (!ctx.access.canEditData) return denyResponse("Role Viewer hanya dapat melihat data.");

  const body = await req.json();
  const parsed = createOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Data pesanan tidak valid." }, { status: 400 });
  }

  const db = getDb();
  let statusId = parsed.data.statusId ?? null;
  if (!statusId) {
    const def = await db
      .prepare("SELECT id FROM subproject_statuses WHERE subproject_id = ? AND is_default = 1 LIMIT 1")
      .get(subId) as { id: string } | undefined;
    statusId = def?.id ?? null;
  }

  const id = newId("ord");
  const ts = nowIso();
  await db.prepare(
    `INSERT INTO order_items (id, subproject_id, buyer_name, phone, menu_type, menu_id, menu_name, variant_id, variant_name, qty, unit_cost, unit_price, status_id, note, updated_by_id, updated_by_name, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    subId,
    parsed.data.buyerName.trim(),
    parsed.data.phone.trim(),
    parsed.data.menuType,
    parsed.data.menuId ?? null,
    parsed.data.menuName.trim(),
    parsed.data.variantId ?? null,
    parsed.data.variantName?.trim() || null,
    parsed.data.qty,
    parsed.data.unitCost,
    parsed.data.unitPrice,
    statusId,
    parsed.data.note.trim(),
    auth.user.id,
    auth.user.fullName,
    ts,
    ts
  );

  const profit = (parsed.data.unitPrice - parsed.data.unitCost) * parsed.data.qty;
  await logActivity({
    projectId: ctx.access.id,
    subprojectId: subId,
    actor: auth.user,
    action: "Create",
    entityType: "Order",
    entityLabel: `Pesanan "${parsed.data.buyerName.trim()}" — ${parsed.data.qty}× ${parsed.data.menuName.trim()} (Untung Rp ${profit.toLocaleString("id-ID")})`,
    afterData: {
      buyerName: parsed.data.buyerName.trim(),
      menuName: parsed.data.menuName.trim(),
      qty: parsed.data.qty,
      unitCost: parsed.data.unitCost,
      unitPrice: parsed.data.unitPrice,
    },
  });

  return NextResponse.json({ id }, { status: 201 });
}
