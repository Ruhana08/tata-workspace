import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireUser } from "@/lib/server/auth";
import { denyResponse, logActivity, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";
import { neutralizeSpreadsheetFormula } from "@/lib/server/validation";
import { loadOrdersAndRekap } from "@/lib/server/orders";

/**
 * Exports the CALCULATED MENU REKAP (menu apa saja, jumlah, harga awal, harga reseller,
 * total modal, total omzet, keuntungan, & total keseluruhan) — NOT the raw imported spreadsheet!
 * In XLSX format, also attaches a second sheet "Detail Pesanan" for complete bookkeeping.
 */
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
  const format = url.searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const q = url.searchParams.get("q") ?? "";
  const statusId = url.searchParams.get("statusId") ?? "ALL";

  const { orders, menuRekap, totals, paymentSummary } = await loadOrdersAndRekap(subId, q, statusId);

  const rekapRows: Record<string, string | number>[] = menuRekap.map((r) => ({
    "Nama Menu": String(neutralizeSpreadsheetFormula(r.menuName)),
    "Varian": String(neutralizeSpreadsheetFormula(r.variantName || "—")),
    "Kategori": r.menuType === "bundle" ? "Bundle" : r.menuType === "product" ? "Produk" : "Custom",
    "Jumlah Order": r.orderCount,
    "Total Qty": r.totalQty,
    "Harga Awal (Rp)": Math.round(r.avgUnitCost),
    "Harga Reseller (Rp)": Math.round(r.avgUnitPrice),
    "Total Modal (Rp)": Math.round(r.totalCost),
    "Total Omzet (Rp)": Math.round(r.totalRevenue),
    "Keuntungan (Rp)": Math.round(r.totalProfit),
  }));

  rekapRows.push({
    "Nama Menu": "TOTAL KESELURUHAN",
    "Varian": "",
    "Kategori": "",
    "Jumlah Order": totals.totalOrders,
    "Total Qty": totals.totalQty,
    "Harga Awal (Rp)": 0,
    "Harga Reseller (Rp)": 0,
    "Total Modal (Rp)": Math.round(totals.totalCost),
    "Total Omzet (Rp)": Math.round(totals.totalRevenue),
    "Keuntungan (Rp)": Math.round(totals.totalProfit),
  });

  const wsRekap = XLSX.utils.json_to_sheet(rekapRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsRekap, "Rekap Menu & Untung");

  const detailRows = orders.map((o) => ({
    "Nama Pembeli": String(neutralizeSpreadsheetFormula(o.buyerName)),
    "No. Telepon": String(neutralizeSpreadsheetFormula(o.phone)),
    "Menu": String(neutralizeSpreadsheetFormula(o.menuName)),
    "Varian": String(neutralizeSpreadsheetFormula(o.variantName || "—")),
    "Qty": o.qty,
    "Harga Awal (Rp)": Math.round(o.unitCost),
    "Harga Reseller (Rp)": Math.round(o.unitPrice),
    "Total Modal (Rp)": Math.round(o.totalCost),
    "Total Jual (Rp)": Math.round(o.totalPrice),
    "Keuntungan (Rp)": Math.round(o.profit),
    "Status": String(neutralizeSpreadsheetFormula(o.statusLabel || "Tanpa Status")),
    "Catatan": String(neutralizeSpreadsheetFormula(o.note)),
  }));
  const wsDetail = XLSX.utils.json_to_sheet(detailRows);
  XLSX.utils.book_append_sheet(wb, wsDetail, "Detail Pesanan");

  const payRows = [
    { "Kategori": "Sudah Bayar", "Jumlah Pesanan": paymentSummary.paidCount, "Nominal (Rp)": Math.round(paymentSummary.paidAmount) },
    { "Kategori": "Belum Bayar (Kurang)", "Jumlah Pesanan": paymentSummary.unpaidCount, "Nominal (Rp)": Math.round(paymentSummary.outstandingAmount) },
    { "Kategori": "Dibatalkan / Diabaikan", "Jumlah Pesanan": paymentSummary.ignoredCount, "Nominal (Rp)": Math.round(paymentSummary.ignoredAmount) },
    { "Kategori": "Total Tagihan Aktif", "Jumlah Pesanan": paymentSummary.billableCount, "Nominal (Rp)": Math.round(paymentSummary.billableAmount) },
    { "Kategori": "Progres Pembayaran (%)", "Jumlah Pesanan": 0, "Nominal (Rp)": paymentSummary.paidPercent },
  ];
  const wsPay = XLSX.utils.json_to_sheet(payRows);
  XLSX.utils.book_append_sheet(wb, wsPay, "Ringkasan Pembayaran");

  const safeName =
    `rekap_${ctx.subproject.name}`.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") ||
    "rekap_menu";

  await logActivity({
    projectId: ctx.access.id,
    subprojectId: subId,
    actor: auth.user,
    action: "Export",
    entityType: "Rekap Menu",
    entityLabel: `Mengekspor rekap ${menuRekap.length} menu (${totals.totalQty} qty, untung Rp ${totals.totalProfit.toLocaleString("id-ID")}) ke ${format.toUpperCase()}`,
  });

  if (format === "csv") {
    const csv = XLSX.utils.sheet_to_csv(wsRekap);
    return new NextResponse("\uFEFF" + csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeName}.csv"`,
      },
    });
  }

  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${safeName}.xlsx"`,
    },
  });
}
