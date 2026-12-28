import type { MenuRekapRowDTO, OrderItemDTO, PaymentBucket, PaymentSummaryDTO } from "@/lib/types";
import { getDb } from "./db";

function inferBucketFallback(label: string | null): PaymentBucket {
  const lower = (label ?? "").toLowerCase();
  if (lower.includes("lunas") || lower.includes("sudah bayar") || lower.includes("diproses") || lower.includes("selesai")) {
    return "paid";
  }
  if (lower.includes("batal")) return "ignored";
  return "unpaid";
}

export async function loadOrdersAndRekap(subId: string, q = "", statusFilter = "ALL") {
  const db = getDb();
  const [rows, statusesRaw] = await Promise.all([
    db
      .prepare(
        `SELECT o.*, s.label AS status_label, s.color AS status_color, s.payment_bucket AS status_payment_bucket
         FROM order_items o
         LEFT JOIN subproject_statuses s ON s.id = o.status_id
         WHERE o.subproject_id = ?
         ORDER BY o.created_at DESC`
      )
      .all<Record<string, unknown>>(subId),
    db
      .prepare("SELECT * FROM subproject_statuses WHERE subproject_id = ? ORDER BY sort_order ASC")
      .all<Record<string, unknown>>(subId),
  ]);

  const allOrders: OrderItemDTO[] = rows.map((r) => {
    const qty = Number(r.qty ?? 1);
    const unitCost = Number(r.unit_cost ?? 0);
    const unitPrice = Number(r.unit_price ?? 0);
    const totalCost = qty * unitCost;
    const totalPrice = qty * unitPrice;
    const statusLabel = r.status_label ? String(r.status_label) : null;
    const bucketRaw = r.status_payment_bucket ? String(r.status_payment_bucket) : null;
    const statusPaymentBucket: PaymentBucket =
      bucketRaw === "paid" || bucketRaw === "unpaid" || bucketRaw === "ignored"
        ? bucketRaw
        : inferBucketFallback(statusLabel);

    return {
      id: String(r.id),
      subprojectId: String(r.subproject_id),
      buyerName: String(r.buyer_name),
      phone: String(r.phone ?? ""),
      menuType: String(r.menu_type) as OrderItemDTO["menuType"],
      menuId: r.menu_id ? String(r.menu_id) : null,
      menuName: String(r.menu_name),
      variantId: r.variant_id ? String(r.variant_id) : null,
      variantName: r.variant_name ? String(r.variant_name) : null,
      qty,
      unitCost,
      unitPrice,
      totalCost,
      totalPrice,
      profit: totalPrice - totalCost,
      statusId: r.status_id ? String(r.status_id) : null,
      statusLabel,
      statusColor: r.status_color ? String(r.status_color) : null,
      statusPaymentBucket,
      note: String(r.note ?? ""),
      updatedByName: String(r.updated_by_name ?? ""),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  });

  // Payment Summary computed across ALL orders (filtered only by search text so users always see paid vs unpaid totals!)
  const ql = q.trim().toLowerCase();
  const searchedOrders = allOrders.filter((o) => {
    if (!ql) return true;
    return (
      o.buyerName.toLowerCase().includes(ql) ||
      o.menuName.toLowerCase().includes(ql) ||
      (o.variantName ?? "").toLowerCase().includes(ql) ||
      o.phone.toLowerCase().includes(ql) ||
      o.note.toLowerCase().includes(ql)
    );
  });

  const paymentSummary: PaymentSummaryDTO = {
    paidCount: 0,
    paidAmount: 0,
    paidCost: 0,
    unpaidCount: 0,
    unpaidAmount: 0,
    unpaidCost: 0,
    ignoredCount: 0,
    ignoredAmount: 0,
    billableCount: 0,
    billableAmount: 0,
    outstandingAmount: 0,
    paidPercent: 0,
  };

  for (const o of searchedOrders) {
    if (o.statusPaymentBucket === "paid") {
      paymentSummary.paidCount += 1;
      paymentSummary.paidAmount += o.totalPrice;
      paymentSummary.paidCost += o.totalCost;
    } else if (o.statusPaymentBucket === "ignored") {
      paymentSummary.ignoredCount += 1;
      paymentSummary.ignoredAmount += o.totalPrice;
    } else {
      paymentSummary.unpaidCount += 1;
      paymentSummary.unpaidAmount += o.totalPrice;
      paymentSummary.unpaidCost += o.totalCost;
    }
  }
  paymentSummary.billableCount = paymentSummary.paidCount + paymentSummary.unpaidCount;
  paymentSummary.billableAmount = paymentSummary.paidAmount + paymentSummary.unpaidAmount;
  paymentSummary.outstandingAmount = paymentSummary.unpaidAmount;
  paymentSummary.paidPercent =
    paymentSummary.billableAmount > 0
      ? Math.round((paymentSummary.paidAmount / paymentSummary.billableAmount) * 100)
      : 0;

  const filteredOrders = searchedOrders.filter((o) => {
    if (statusFilter === "PAID") return o.statusPaymentBucket === "paid";
    if (statusFilter === "UNPAID") return o.statusPaymentBucket === "unpaid";
    if (statusFilter === "IGNORED") return o.statusPaymentBucket === "ignored";
    if (statusFilter === "NONE") return o.statusId === null;
    if (statusFilter !== "ALL") return o.statusId === statusFilter;
    return true;
  });

  const rekapMap = new Map<string, MenuRekapRowDTO>();
  for (const o of filteredOrders) {
    const key = `${o.menuType}::${o.menuName.toLowerCase()}::${(o.variantName ?? "").toLowerCase()}`;
    const existing = rekapMap.get(key);
    if (!existing) {
      rekapMap.set(key, {
        menuKey: key,
        menuName: o.menuName,
        variantName: o.variantName,
        menuType: o.menuType,
        totalQty: o.qty,
        avgUnitCost: o.unitCost,
        avgUnitPrice: o.unitPrice,
        totalCost: o.totalCost,
        totalRevenue: o.totalPrice,
        totalProfit: o.profit,
        orderCount: 1,
      });
    } else {
      existing.totalQty += o.qty;
      existing.totalCost += o.totalCost;
      existing.totalRevenue += o.totalPrice;
      existing.totalProfit += o.profit;
      existing.orderCount += 1;
      existing.avgUnitCost = existing.totalQty > 0 ? existing.totalCost / existing.totalQty : 0;
      existing.avgUnitPrice = existing.totalQty > 0 ? existing.totalRevenue / existing.totalQty : 0;
    }
  }

  const menuRekap = Array.from(rekapMap.values()).sort((a, b) => b.totalQty - a.totalQty);

  const totals = {
    totalOrders: filteredOrders.length,
    totalQty: filteredOrders.reduce((s, o) => s + o.qty, 0),
    totalCost: filteredOrders.reduce((s, o) => s + o.totalCost, 0),
    totalRevenue: filteredOrders.reduce((s, o) => s + o.totalPrice, 0),
    totalProfit: filteredOrders.reduce((s, o) => s + o.profit, 0),
  };

  const statusCounts = statusesRaw.map((st) => ({
    id: String(st.id),
    label: String(st.label),
    color: String(st.color),
    paymentBucket: ((st.payment_bucket as PaymentBucket) ?? "unpaid"),
    count: allOrders.filter((o) => o.statusId === String(st.id)).length,
  }));

  return {
    orders: filteredOrders,
    menuRekap,
    totals,
    paymentSummary,
    statusCounts,
    allOrdersCount: allOrders.length,
  };
}
