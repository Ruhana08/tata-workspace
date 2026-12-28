"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Download,
  Search,
  Palette,
  Trash2,
  Pencil,
  CheckSquare,
  RotateCcw,
  TrendingUp,
  ChevronDown,
  Wallet,
  Sparkles,
  Eye,
  EyeOff,
} from "lucide-react";
import { apiFetch, formatCurrency } from "@/lib/format";
import type {
  BundleDTO,
  MenuRekapRowDTO,
  OrderItemDTO,
  PaymentBucket,
  PaymentSummaryDTO,
  ProductDTO,
  StatusDTO,
} from "@/lib/types";
import { useToast } from "./Toast";
import { Badge, Button, Card, ConfirmDialog, Input, Modal, Select } from "./ui";

interface OrdersApiResponse {
  orders: OrderItemDTO[];
  menuRekap: MenuRekapRowDTO[];
  totals: {
    totalOrders: number;
    totalQty: number;
    totalCost: number;
    totalRevenue: number;
    totalProfit: number;
  };
  paymentSummary: PaymentSummaryDTO;
  statusCounts: { id: string; label: string; color: string; paymentBucket: PaymentBucket; count: number }[];
  allOrdersCount: number;
}

const BUCKET_LABELS: Record<PaymentBucket, string> = {
  paid: "Sudah Bayar",
  unpaid: "Belum Bayar",
  ignored: "Diabaikan / Batal",
};

const PRESET_COLORS = [
  "#D97706", // Amber
  "#6D28D9", // Purple
  "#16A34A", // Green
  "#2563EB", // Blue
  "#0D9488", // Teal
  "#DB2777", // Pink
  "#DC2626", // Red
  "#475569", // Slate
];

function StatusPill({ label, color }: { label: string | null; color: string | null }) {
  const c = color || "#64748B";
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold whitespace-nowrap border"
      style={{
        backgroundColor: `${c}1A`,
        color: c,
        borderColor: `${c}44`,
      }}
    >
      <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: c }} />
      {label || "Tanpa Status"}
    </span>
  );
}

export function SubprojectRekapTab({
  subprojectId,
  products,
  bundles,
  statuses,
  canEdit,
  canManage,
  onRefreshSubproject,
}: {
  subprojectId: string;
  products: ProductDTO[];
  bundles: BundleDTO[];
  statuses: StatusDTO[];
  canEdit: boolean;
  canManage: boolean;
  onRefreshSubproject: () => Promise<void>;
}) {
  const { showToast } = useToast();

  const [data, setData] = useState<OrdersApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Checklist bulk selection
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [bulkStatusId, setBulkStatusId] = useState<string>("");
  const [bulkDelOpen, setBulkDelOpen] = useState(false);

  // Bulk Rematch Menu / Price Modal ("edit mencocokkan menu/tabel sekaligus")
  const [bulkMenuOpen, setBulkMenuOpen] = useState(false);
  const [bmType, setBmType] = useState<"product" | "bundle" | "custom">("product");
  const [bmChoice, setBmChoice] = useState("");
  const [bmVariantId, setBmVariantId] = useState("");
  const [bmName, setBmName] = useState("");
  const [bmVariantName, setBmVariantName] = useState("");
  const [bmCost, setBmCost] = useState("0");
  const [bmPrice, setBmPrice] = useState("0");
  const [bmUpdateQty, setBmUpdateQty] = useState(false);
  const [bmQty, setBmQty] = useState("1");
  const [bmSaveAlias, setBmSaveAlias] = useState(true);

  // Mobile expandable cards
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Compact vs Detailed Rekap table toggle (default: clean 4-column summary)
  const [showRekapDetail, setShowRekapDetail] = useState(false);

  // Order Add / Edit modal (captures Harga Awal & Harga Reseller!)
  const [orderModal, setOrderModal] = useState<{ mode: "add" | "edit"; order?: OrderItemDTO } | null>(null);
  const [oBuyer, setOBuyer] = useState("");
  const [oPhone, setOPhone] = useState("");
  const [oMenuType, setOMenuType] = useState<"product" | "bundle" | "custom">("bundle");
  const [oMenuChoice, setOMenuChoice] = useState("");
  const [oMenuName, setOMenuName] = useState("");
  const [oVariantId, setOVariantId] = useState("");
  const [oVariantName, setOVariantName] = useState("");
  const [oQty, setOQty] = useState("1");
  const [oCost, setOCost] = useState("0");
  const [oPrice, setOPrice] = useState("0");
  const [oStatusId, setOStatusId] = useState("");
  const [oNote, setONote] = useState("");
  const [deletingOrder, setDeletingOrder] = useState<OrderItemDTO | null>(null);

  // Status Manager Modal
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [newStsLabel, setNewStsLabel] = useState("");
  const [newStsColor, setNewStsColor] = useState("#6D28D9");
  const [newStsBucket, setNewStsBucket] = useState<PaymentBucket>("unpaid");

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (query.trim()) sp.set("q", query.trim());
      if (statusFilter !== "ALL") sp.set("statusId", statusFilter);
      const res = await apiFetch<OrdersApiResponse>(`/api/subprojects/${subprojectId}/orders?${sp.toString()}`);
      setData(res);
      setSelectedIds({});
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal memuat rekap menu.", "error");
    } finally {
      setLoading(false);
    }
  }, [subprojectId, query, statusFilter, showToast]);

  useEffect(() => {
    const t = setTimeout(() => void loadOrders(), 120);
    return () => clearTimeout(t);
  }, [loadOrders]);

  useEffect(() => {
    if (!bulkStatusId && statuses.length > 0) {
      setBulkStatusId(statuses[0].id);
    }
  }, [statuses, bulkStatusId]);

  const applySelectedMenu = (type: "product" | "bundle" | "custom", id: string, variantId = "") => {
    setOMenuType(type);
    setOMenuChoice(id);
    setOVariantId(variantId);

    if (type === "bundle") {
      const b = bundles.find((x) => x.id === id);
      if (b) {
        setOMenuName(b.name);
        setOVariantName(b.items.map((i) => `${i.qty}× ${i.variantName || i.productName}`).join(", "));
        setOCost(String(b.costPrice ?? 0));
        setOPrice(String(b.price ?? 0));
      }
    } else if (type === "product") {
      const p = products.find((x) => x.id === id);
      if (p) {
        const v = variantId ? p.variants.find((vr) => vr.id === variantId) : undefined;
        setOMenuName(p.name);
        setOVariantName(v?.name ?? "");
        setOCost(String((p.costPrice ?? 0) + (v?.costAdjustment ?? 0)));
        setOPrice(String((p.resellerPrice ?? p.basePrice ?? 0) + (v?.priceAdjustment ?? 0)));
      }
    }
  };

  const openAddOrder = () => {
    setOBuyer("");
    setOPhone("");
    setOQty("1");
    setONote("");
    const defStatus = statuses.find((s) => s.isDefault) ?? statuses[0];
    setOStatusId(defStatus?.id ?? "");

    if (bundles.length > 0) {
      applySelectedMenu("bundle", bundles[0].id);
    } else if (products.length > 0) {
      applySelectedMenu("product", products[0].id, products[0].variants[0]?.id ?? "");
    } else {
      setOMenuType("custom");
      setOMenuChoice("");
      setOMenuName("");
      setOVariantId("");
      setOVariantName("");
      setOCost("0");
      setOPrice("0");
    }
    setOrderModal({ mode: "add" });
  };

  const openEditOrder = (o: OrderItemDTO) => {
    setOBuyer(o.buyerName);
    setOPhone(o.phone);
    setOMenuType(o.menuType);
    setOMenuChoice(o.menuId ?? "");
    setOMenuName(o.menuName);
    setOVariantId(o.variantId ?? "");
    setOVariantName(o.variantName ?? "");
    setOQty(String(o.qty));
    setOCost(String(o.unitCost));
    setOPrice(String(o.unitPrice));
    setOStatusId(o.statusId ?? "");
    setONote(o.note);
    setOrderModal({ mode: "edit", order: o });
  };

  const saveOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderModal) return;
    try {
      if (orderModal.mode === "add") {
        await apiFetch(`/api/subprojects/${subprojectId}/orders`, {
          method: "POST",
          body: JSON.stringify({
            buyerName: oBuyer.trim(),
            phone: oPhone.trim(),
            menuType: oMenuType,
            menuId: oMenuType === "custom" ? null : oMenuChoice || null,
            menuName: oMenuName.trim(),
            variantId: oMenuType === "product" && oVariantId ? oVariantId : null,
            variantName: oVariantName.trim() || null,
            qty: Number(oQty || 1),
            unitCost: Number(oCost || 0),
            unitPrice: Number(oPrice || 0),
            statusId: oStatusId || null,
            note: oNote.trim(),
          }),
        });
        showToast("Pesanan menu berhasil dicatat.");
      } else if (orderModal.order) {
        await apiFetch(`/api/orders/${orderModal.order.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            buyerName: oBuyer.trim(),
            phone: oPhone.trim(),
            menuName: oMenuName.trim(),
            variantName: oVariantName.trim() || null,
            qty: Number(oQty || 1),
            unitCost: Number(oCost || 0),
            unitPrice: Number(oPrice || 0),
            statusId: oStatusId || null,
            note: oNote.trim(),
          }),
        });
        showToast("Pesanan berhasil diperbarui.");
      }
      setOrderModal(null);
      await loadOrders();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menyimpan pesanan.", "error");
    }
  };

  const handleBulkStatus = async () => {
    const ids = Object.keys(selectedIds).filter((k) => selectedIds[k]);
    if (ids.length === 0) return;
    try {
      const res = await apiFetch<{ affected: number }>(`/api/subprojects/${subprojectId}/orders/bulk`, {
        method: "POST",
        body: JSON.stringify({ orderIds: ids, action: "set_status", statusId: bulkStatusId || null }),
      });
      showToast(`Status ${res.affected} pesanan berhasil diperbarui sekaligus.`);
      await loadOrders();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal mengubah status massal.", "error");
    }
  };

  const handleBulkDelete = async () => {
    const ids = Object.keys(selectedIds).filter((k) => selectedIds[k]);
    if (ids.length === 0) return;
    try {
      const res = await apiFetch<{ affected: number }>(`/api/subprojects/${subprojectId}/orders/bulk`, {
        method: "POST",
        body: JSON.stringify({ orderIds: ids, action: "delete" }),
      });
      showToast(`${res.affected} pesanan berhasil dihapus.`);
      await loadOrders();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menghapus massal.", "error");
    }
  };

  const applyBulkMenuChoice = (type: "product" | "bundle" | "custom", id: string, variantId = "") => {
    setBmType(type);
    setBmChoice(id);
    setBmVariantId(variantId);
    if (type === "bundle") {
      const b = bundles.find((x) => x.id === id);
      if (b) {
        setBmName(b.name);
        setBmVariantName(b.items.map((i) => `${i.qty}× ${i.variantName || i.productName}`).join(", "));
        setBmCost(String(b.costPrice ?? 0));
        setBmPrice(String(b.price ?? 0));
      }
    } else if (type === "product") {
      const p = products.find((x) => x.id === id);
      if (p) {
        const v = variantId ? p.variants.find((vr) => vr.id === variantId) : undefined;
        setBmName(p.name);
        setBmVariantName(v?.name ?? "");
        setBmCost(String((p.costPrice ?? 0) + (v?.costAdjustment ?? 0)));
        setBmPrice(String((p.resellerPrice ?? p.basePrice ?? 0) + (v?.priceAdjustment ?? 0)));
      }
    }
  };

  const openBulkMenuModal = () => {
    setBmUpdateQty(false);
    setBmQty("1");
    setBmSaveAlias(true);
    if (bundles.length > 0) {
      applyBulkMenuChoice("bundle", bundles[0].id);
    } else if (products.length > 0) {
      applyBulkMenuChoice("product", products[0].id, products[0].variants[0]?.id ?? "");
    } else {
      setBmType("custom");
      setBmChoice("");
      setBmVariantId("");
      setBmName("");
      setBmVariantName("");
      setBmCost("0");
      setBmPrice("0");
    }
    setBulkMenuOpen(true);
  };

  const handleBulkMenuSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ids = Object.keys(selectedIds).filter((k) => selectedIds[k]);
    if (ids.length === 0) return;
    if (!bmName.trim()) {
      showToast("Nama menu wajib diisi.", "error");
      return;
    }
    try {
      const res = await apiFetch<{ affected: number; aliasesSaved: number }>(
        `/api/subprojects/${subprojectId}/orders/bulk`,
        {
          method: "POST",
          body: JSON.stringify({
            orderIds: ids,
            action: "set_menu",
            menu: {
              menuType: bmType,
              menuId: bmType === "custom" ? null : bmChoice || null,
              menuName: bmName.trim(),
              variantId: bmType === "product" && bmVariantId ? bmVariantId : null,
              variantName: bmVariantName.trim() || null,
              unitCost: Number(bmCost || 0),
              unitPrice: Number(bmPrice || 0),
              qty: bmUpdateQty ? Math.max(1, Number(bmQty || 1)) : null,
              saveAlias: bmSaveAlias,
            },
          }),
        }
      );
      setBulkMenuOpen(false);
      showToast(
        `${res.affected} pesanan dicocokkan ke "${bmName.trim()}"${
          res.aliasesSaved > 0 ? ` · ${res.aliasesSaved} alias disimpan otomatis.` : "."
        }`
      );
      await loadOrders();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal mencocokkan menu sekaligus.", "error");
    }
  };

  const selectSameMenuRows = (menuName: string, variantName: string | null) => {
    const next: Record<string, boolean> = {};
    orders.forEach((o) => {
      if (o.menuName === menuName && (o.variantName ?? "") === (variantName ?? "")) {
        next[o.id] = true;
      }
    });
    setSelectedIds(next);
    showToast(
      `${Object.keys(next).length} pesanan "${menuName}" dipilih. Klik Cocokkan Menu untuk ubah sekaligus.`
    );
  };

  const handleAddStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStsLabel.trim()) return;
    try {
      await apiFetch(`/api/subprojects/${subprojectId}/statuses`, {
        method: "POST",
        body: JSON.stringify({ label: newStsLabel.trim(), color: newStsColor, paymentBucket: newStsBucket }),
      });
      setNewStsLabel("");
      showToast("Status baru berhasil ditambahkan.");
      await onRefreshSubproject();
      await loadOrders();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menambah status.", "error");
    }
  };

  const handleUpdateStatus = async (id: string, patch: { label?: string; color?: string; paymentBucket?: PaymentBucket }) => {
    try {
      await apiFetch(`/api/statuses/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
      await onRefreshSubproject();
      await loadOrders();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal mengubah status.", "error");
    }
  };

  const handleDeleteStatus = async (id: string, label: string) => {
    try {
      await apiFetch(`/api/statuses/${id}`, { method: "DELETE" });
      showToast(`Status "${label}" dihapus.`);
      await onRefreshSubproject();
      await loadOrders();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menghapus status.", "error");
    }
  };

  const orders = data?.orders ?? [];
  const menuRekap = data?.menuRekap ?? [];
  const totals = data?.totals ?? { totalOrders: 0, totalQty: 0, totalCost: 0, totalRevenue: 0, totalProfit: 0 };
  const pay = data?.paymentSummary ?? {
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
  const marginPct = totals.totalRevenue > 0 ? ((totals.totalProfit / totals.totalRevenue) * 100).toFixed(1) : "0.0";
  const bmProductObj = bmType === "product" ? products.find((p) => p.id === bmChoice) : undefined;

  const selectedCount = Object.values(selectedIds).filter(Boolean).length;
  const allSelected = orders.length > 0 && selectedCount === orders.length;

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds({});
    } else {
      const next: Record<string, boolean> = {};
      orders.forEach((o) => { next[o.id] = true; });
      setSelectedIds(next);
    }
  };

  const exportUrl = (format: "xlsx" | "csv") => {
    const sp = new URLSearchParams({ format });
    if (query.trim()) sp.set("q", query.trim());
    if (statusFilter !== "ALL") sp.set("statusId", statusFilter);
    return `/api/subprojects/${subprojectId}/orders/export?${sp.toString()}`;
  };

  const estQty = Math.max(1, Number(oQty || 1));
  const estProfit = (Number(oPrice || 0) - Number(oCost || 0)) * estQty;
  const activeProductObj = oMenuType === "product" ? products.find((p) => p.id === oMenuChoice) : undefined;

  return (
    <div className="space-y-5">
      {/* KPI Dashboard Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card className="p-4">
          <p className="text-[11.5px] font-semibold text-ink-secondary">Total Pesanan / Qty</p>
          <p className="mt-1 text-xl font-extrabold text-ink">
            {totals.totalOrders} <span className="text-sm font-semibold text-ink-secondary">({totals.totalQty} qty)</span>
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11.5px] font-semibold text-ink-secondary">Total Harga Awal (Modal)</p>
          <p className="mt-1 text-xl font-extrabold text-ink">{formatCurrency(totals.totalCost)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11.5px] font-semibold text-ink-secondary">Total Harga Reseller (Omzet)</p>
          <p className="mt-1 text-xl font-extrabold text-purple">{formatCurrency(totals.totalRevenue)}</p>
        </Card>
        <Card className="border-mango-border bg-mango-soft p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11.5px] font-semibold text-[#8A4B00]">Total Keuntungan</p>
            <TrendingUp className="h-3.5 w-3.5 text-[#8A4B00]" />
          </div>
          <p className="mt-1 text-xl font-extrabold text-ink">
            {totals.totalProfit >= 0 ? "+" : ""}
            {formatCurrency(totals.totalProfit)}
          </p>
        </Card>
        <Card className="col-span-2 p-4 lg:col-span-1">
          <p className="text-[11.5px] font-semibold text-ink-secondary">Margin Keuntungan</p>
          <p className="mt-1 text-xl font-extrabold text-green-700">{marginPct}%</p>
        </Card>
      </div>

      {/* Ringkasan Pembayaran: Sudah Bayar vs Belum Bayar & Kurang Berapa */}
      <Card className="space-y-3 border-purple-border bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-purple-soft text-purple">
              <Wallet className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-ink">Ringkasan Pembayaran</h2>
              <p className="text-[11.5px] text-ink-secondary">
                {pay.paidPercent}% terkumpul dari total tagihan aktif {formatCurrency(pay.billableAmount)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === "PAID" ? "ALL" : "PAID")}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                statusFilter === "PAID"
                  ? "border-green-700 bg-green-700 text-white"
                  : "border-green-200 bg-green-50 text-green-800 hover:border-green-500"
              }`}
            >
              Sudah Bayar ({pay.paidCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === "UNPAID" ? "ALL" : "UNPAID")}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                statusFilter === "UNPAID"
                  ? "border-amber-600 bg-amber-600 text-white"
                  : "border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-500"
              }`}
            >
              Belum Bayar ({pay.unpaidCount})
            </button>
          </div>
        </div>

        <div className="h-2.5 w-full overflow-hidden rounded-full bg-mint-subtle">
          <div
            className="h-full rounded-full bg-purple transition-all duration-300"
            style={{ width: `${Math.min(100, Math.max(0, pay.paidPercent))}%` }}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-green-200 bg-green-50/70 p-3">
            <p className="text-[11px] font-semibold text-green-800">Sudah Bayar (Terkumpul)</p>
            <p className="mt-0.5 text-lg font-extrabold text-green-800">{formatCurrency(pay.paidAmount)}</p>
            <p className="text-[11px] text-green-700">{pay.paidCount} pesanan lunas / selesai</p>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3">
            <p className="text-[11px] font-semibold text-amber-900">Belum Bayar (Kurang Berapa)</p>
            <p className="mt-0.5 text-lg font-extrabold text-amber-900">
              {pay.outstandingAmount > 0 ? `Kurang ${formatCurrency(pay.outstandingAmount)}` : "Lunas Semua!"}
            </p>
            <p className="text-[11px] text-amber-800">{pay.unpaidCount} pesanan belum lunas / DP</p>
          </div>

          <div className="rounded-xl border border-mint-border bg-mint-soft p-3">
            <p className="text-[11px] font-semibold text-ink-secondary">Total Tagihan Aktif</p>
            <p className="mt-0.5 text-lg font-extrabold text-purple">{formatCurrency(pay.billableAmount)}</p>
            <p className="text-[11px] text-ink-muted">
              {pay.billableCount} pesanan aktif
              {pay.ignoredCount > 0 ? ` · ${pay.ignoredCount} batal (${formatCurrency(pay.ignoredAmount)})` : ""}
            </p>
          </div>
        </div>
      </Card>

      {/* Action & Status Filter Bar */}
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative min-w-[200px] max-w-sm flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari pembeli, menu, varian..."
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canManage && (
              <Button variant="outlinePurple" size="sm" onClick={() => setStatusModalOpen(true)}>
                <Palette className="h-3.5 w-3.5" />
                Kelola Status
              </Button>
            )}
            <a href={exportUrl("xlsx")} download>
              <Button variant="outline" size="sm">
                <Download className="h-3.5 w-3.5" />
                Ekspor Rekap XLSX
              </Button>
            </a>
            <a href={exportUrl("csv")} download>
              <Button variant="outline" size="sm">
                <Download className="h-3.5 w-3.5" />
                CSV
              </Button>
            </a>
            {canEdit && (
              <Button variant="primary" size="sm" onClick={openAddOrder}>
                <Plus className="h-4 w-4" />
                Catat Pesanan Menu
              </Button>
            )}
          </div>
        </div>

        {/* Colored Status Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStatusFilter("ALL")}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
              statusFilter === "ALL"
                ? "border-purple bg-purple text-white"
                : "border-mint-border bg-white text-ink-body hover:border-purple"
            }`}
          >
            Semua ({data?.allOrdersCount ?? 0})
          </button>
          {(data?.statusCounts ?? []).map((sc) => {
            const active = statusFilter === sc.id;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => setStatusFilter(sc.id)}
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition"
                style={{
                  backgroundColor: active ? sc.color : `${sc.color}14`,
                  color: active ? "#FFFFFF" : sc.color,
                  borderColor: active ? sc.color : `${sc.color}55`,
                }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: active ? "#FFFFFF" : sc.color }}
                />
                {sc.label} ({sc.count})
              </button>
            );
          })}
          {(query || statusFilter !== "ALL") && (
            <button
              type="button"
              onClick={() => { setQuery(""); setStatusFilter("ALL"); }}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-purple hover:underline"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          )}
        </div>
      </Card>

      {/* 1. TABEL REKAP PENJUMLAHAN MENU & KEUNTUNGAN (Sumber Export!) */}
      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-mint-border px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-ink">Rekap Penjumlahan Menu &amp; Keuntungan</h2>
            <p className="text-xs text-ink-secondary">
              Otomatis dihitung dari daftar pesanan di bawah — tabel ini yang diekspor ke XLSX/CSV.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="purple">{menuRekap.length} jenis menu</Badge>
            {menuRekap.length > 0 && (
              <button
                type="button"
                onClick={() => setShowRekapDetail((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  showRekapDetail
                    ? "border-purple bg-purple text-white"
                    : "border-purple-border bg-white text-purple hover:bg-purple-soft"
                }`}
              >
                {showRekapDetail ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    Ringkas
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    Lihat Detail
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {menuRekap.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-ink-secondary">
            Belum ada pesanan menu yang tercatat untuk direkap.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-mint-border bg-mint-soft text-xs font-bold text-ink-secondary">
                  <th className="px-4 py-3">Menu</th>
                  {showRekapDetail && (
                    <>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Harga Awal</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Harga Reseller</th>
                    </>
                  )}
                  <th className="px-4 py-3 text-right whitespace-nowrap">Untung / pcs</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Jumlah</th>
                  {showRekapDetail && (
                    <>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Total Modal</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Total Omzet</th>
                    </>
                  )}
                  <th className="px-4 py-3 text-right whitespace-nowrap">Total Untung</th>
                </tr>
              </thead>
              <tbody>
                {menuRekap.map((r) => {
                  const unitProfit = r.avgUnitPrice - r.avgUnitCost;
                  return (
                    <tr key={r.menuKey} className="border-b border-mint-border transition hover:bg-mint-soft/50">
                      <td className="px-4 py-3 align-top">
                        <div className="font-bold text-ink leading-snug">
                          {r.menuName}
                          {r.menuType === "bundle" && (
                            <span className="ml-1.5 rounded bg-purple-soft px-1.5 py-0.5 text-[10px] font-semibold text-purple">
                              Bundle
                            </span>
                          )}
                          {r.menuType === "custom" && (
                            <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-ink-secondary">
                              Custom
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-muted">
                          {r.variantName && <span className="text-ink-secondary">{r.variantName} ·</span>}
                          <span>{r.orderCount} order</span>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => selectSameMenuRows(r.menuName, r.variantName)}
                              className="font-semibold text-purple hover:underline"
                              title="Centang semua pesanan dengan menu ini untuk dicocokkan sekaligus"
                            >
                              Pilih {r.orderCount}
                            </button>
                          )}
                        </div>
                      </td>
                      {showRekapDetail && (
                        <>
                          <td className="px-4 py-3 text-right whitespace-nowrap text-ink-secondary">
                            {formatCurrency(r.avgUnitCost)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap font-semibold text-purple">
                            {formatCurrency(r.avgUnitPrice)}
                          </td>
                        </>
                      )}
                      <td
                        className={`px-4 py-3 text-right whitespace-nowrap font-semibold ${
                          unitProfit >= 0 ? "text-ink" : "text-red-700"
                        }`}
                      >
                        {unitProfit >= 0 ? "+" : ""}
                        {formatCurrency(unitProfit)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-bold text-ink">
                        {r.totalQty}
                      </td>
                      {showRekapDetail && (
                        <>
                          <td className="px-4 py-3 text-right whitespace-nowrap text-ink-secondary">
                            {formatCurrency(r.totalCost)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap font-semibold text-purple">
                            {formatCurrency(r.totalRevenue)}
                          </td>
                        </>
                      )}
                      <td
                        className={`px-4 py-3 text-right whitespace-nowrap font-extrabold ${
                          r.totalProfit >= 0 ? "text-green-700" : "text-red-700"
                        }`}
                      >
                        {r.totalProfit >= 0 ? "+" : ""}
                        {formatCurrency(r.totalProfit)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-purple-border bg-purple-soft/60 font-extrabold text-ink">
                  <td colSpan={showRekapDetail ? 3 : 1} className="px-4 py-3 text-purple">
                    TOTAL
                  </td>
                  <td className="px-4 py-3 text-right text-xs font-semibold text-ink-secondary whitespace-nowrap">
                    Margin {marginPct}%
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">{totals.totalQty}</td>
                  {showRekapDetail && (
                    <>
                      <td className="px-4 py-3 text-right whitespace-nowrap">{formatCurrency(totals.totalCost)}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap text-purple">
                        {formatCurrency(totals.totalRevenue)}
                      </td>
                    </>
                  )}
                  <td
                    className={`px-4 py-3 text-right whitespace-nowrap ${
                      totals.totalProfit >= 0 ? "text-green-800" : "text-red-700"
                    }`}
                  >
                    {totals.totalProfit >= 0 ? "+" : ""}
                    {formatCurrency(totals.totalProfit)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      {/* 2. CHECKLIST DAFTAR PESANAN (Bulk Status & Delete!) */}
      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-mint-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <CheckSquare className="h-4 w-4 text-purple" />
            <h2 className="text-base font-bold text-ink">Daftar Pesanan Menu ({orders.length})</h2>
          </div>
          {canEdit && orders.length > 0 && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink-secondary md:hidden">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={toggleAll}
                className="h-4 w-4 accent-purple"
              />
              Pilih Semua
            </label>
          )}
        </div>

        {/* Sticky Bulk Action Bar when rows are checked */}
        {canEdit && selectedCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-purple-border bg-purple-soft px-5 py-3">
            <span className="text-xs font-bold text-purple">
              {selectedCount} pesanan dipilih
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="sm" onClick={openBulkMenuModal}>
                <Sparkles className="h-3.5 w-3.5" />
                Cocokkan Menu / Harga
              </Button>
              <Select
                value={bulkStatusId}
                onChange={(e) => setBulkStatusId(e.target.value)}
                className="min-h-[34px] min-w-[160px] py-1 text-xs font-semibold"
              >
                {statuses.map((s) => (
                  <option key={s.id} value={s.id}>
                    Ubah ke: {s.label}
                  </option>
                ))}
              </Select>
              <Button variant="secondary" size="sm" onClick={handleBulkStatus}>
                Terapkan Status
              </Button>
              <Button variant="dangerOutline" size="sm" onClick={() => setBulkDelOpen(true)}>
                <Trash2 className="h-3.5 w-3.5" />
                Hapus
              </Button>
            </div>
          </div>
        )}

        {loading && !data ? (
          <div className="p-8 text-center text-sm text-ink-secondary">Memuat daftar pesanan...</div>
        ) : orders.length === 0 ? (
          <div className="p-10 text-center text-sm text-ink-secondary">
            Tidak ada pesanan yang cocok. Klik <strong>Catat Pesanan Menu</strong> untuk mulai menambahkan.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-mint-border bg-mint-soft text-xs font-bold text-ink-secondary">
                    {canEdit && (
                      <th className="w-10 px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label="Pilih semua pesanan"
                          checked={allSelected}
                          onChange={toggleAll}
                          className="h-4 w-4 accent-purple"
                        />
                      </th>
                    )}
                    <th className="px-3 py-3">Pembeli</th>
                    <th className="px-3 py-3">Menu &amp; Varian</th>
                    <th className="px-3 py-3 text-right">Qty</th>
                    <th className="px-3 py-3 text-right whitespace-nowrap">Harga Awal</th>
                    <th className="px-3 py-3 text-right whitespace-nowrap">Harga Reseller</th>
                    <th className="px-3 py-3 text-right whitespace-nowrap">Untung</th>
                    <th className="px-3 py-3">Status</th>
                    {canEdit && <th className="px-4 py-3 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o) => {
                    const checked = Boolean(selectedIds[o.id]);
                    return (
                      <tr
                        key={o.id}
                        className={`border-b border-mint-border last:border-0 ${
                          checked ? "bg-purple-soft/45" : "hover:bg-mint-soft/50"
                        }`}
                      >
                        {canEdit && (
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => setSelectedIds((prev) => ({ ...prev, [o.id]: e.target.checked }))}
                              className="h-4 w-4 accent-purple"
                            />
                          </td>
                        )}
                        <td className="px-3 py-3">
                          <p className="font-bold text-ink">{o.buyerName}</p>
                          {o.phone && <p className="text-[11px] text-ink-muted">{o.phone}</p>}
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-semibold text-ink">{o.menuName}</p>
                          {o.variantName && <p className="text-[11px] text-ink-secondary">{o.variantName}</p>}
                        </td>
                        <td className="px-3 py-3 text-right font-bold">{o.qty}</td>
                        <td className="px-3 py-3 text-right whitespace-nowrap text-ink-secondary">{formatCurrency(o.totalCost)}</td>
                        <td className="px-3 py-3 text-right whitespace-nowrap font-semibold text-purple">{formatCurrency(o.totalPrice)}</td>
                        <td className="px-3 py-3 text-right whitespace-nowrap font-bold text-green-700">+{formatCurrency(o.profit)}</td>
                        <td className="px-3 py-3">
                          <StatusPill label={o.statusLabel} color={o.statusColor} />
                        </td>
                        {canEdit && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openEditOrder(o)}
                              className="rounded-lg px-2 py-1 text-xs font-semibold text-purple hover:bg-purple-soft"
                            >
                              Ubah
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingOrder(o)}
                              className="rounded-lg px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                            >
                              Hapus
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards with Checkboxes */}
            <div className="divide-y divide-mint-border md:hidden">
              {orders.map((o) => {
                const checked = Boolean(selectedIds[o.id]);
                const isOpen = Boolean(expandedIds[o.id]);
                return (
                  <div key={o.id} className={checked ? "bg-purple-soft/45" : "bg-white"}>
                    <div className="flex items-start gap-3 p-4">
                      {canEdit && (
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => setSelectedIds((prev) => ({ ...prev, [o.id]: e.target.checked }))}
                          className="mt-1 h-4 w-4 shrink-0 accent-purple"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedIds((prev) => ({ ...prev, [o.id]: !prev[o.id] }))}
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-ink">{o.buyerName}</span>
                            <StatusPill label={o.statusLabel} color={o.statusColor} />
                          </div>
                          <p className="text-xs text-ink-secondary">
                            {o.qty}× {o.menuName} · <strong className="text-green-700">+{formatCurrency(o.profit)}</strong>
                          </p>
                        </div>
                        <ChevronDown className={`h-4 w-4 shrink-0 text-purple transition-transform ${isOpen ? "rotate-180" : ""}`} />
                      </button>
                    </div>
                    {isOpen && (
                      <div className="space-y-2 border-t border-mint-border px-4 pb-4 pt-3 text-xs">
                        <div className="flex justify-between">
                          <span className="text-ink-secondary">Varian</span>
                          <span className="font-semibold text-ink">{o.variantName || "—"}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-ink-secondary">Total Harga Awal</span>
                          <span className="font-semibold text-ink">{formatCurrency(o.totalCost)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-ink-secondary">Total Harga Reseller</span>
                          <span className="font-bold text-purple">{formatCurrency(o.totalPrice)}</span>
                        </div>
                        {o.note && (
                          <div className="flex justify-between gap-3">
                            <span className="text-ink-secondary">Catatan</span>
                            <span className="text-right text-ink">{o.note}</span>
                          </div>
                        )}
                        {canEdit && (
                          <div className="flex gap-2 pt-2">
                            <Button variant="outline" size="sm" className="flex-1" onClick={() => openEditOrder(o)}>
                              <Pencil className="h-3.5 w-3.5" /> Ubah
                            </Button>
                            <Button variant="dangerOutline" size="sm" onClick={() => setDeletingOrder(o)}>
                              <Trash2 className="h-3.5 w-3.5" /> Hapus
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Card>

      {/* Order Add / Edit Modal */}
      <Modal
        open={Boolean(orderModal)}
        title={orderModal?.mode === "edit" ? "Ubah Pesanan Menu" : "Catat Pesanan Menu"}
        onClose={() => setOrderModal(null)}
        footer={
          <>
            <Button variant="outline" onClick={() => setOrderModal(null)}>Batal</Button>
            <Button variant="primary" onClick={saveOrder}>Simpan Pesanan</Button>
          </>
        }
      >
        <form onSubmit={saveOrder} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Nama Pembeli *</label>
              <Input value={oBuyer} onChange={(e) => setOBuyer(e.target.value)} placeholder="Contoh: Nadia Putri" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">No. Telepon</label>
              <Input value={oPhone} onChange={(e) => setOPhone(e.target.value)} placeholder="0812..." />
            </div>
          </div>

          {orderModal?.mode === "add" && (
            <div className="space-y-2 rounded-xl border border-mint-border bg-mint-soft p-3">
              <div className="flex gap-1.5">
                {(["bundle", "product", "custom"] as const).map((tp) => (
                  <button
                    key={tp}
                    type="button"
                    onClick={() => {
                      if (tp === "bundle" && bundles[0]) applySelectedMenu("bundle", bundles[0].id);
                      else if (tp === "product" && products[0]) applySelectedMenu("product", products[0].id, products[0].variants[0]?.id ?? "");
                      else { setOMenuType("custom"); setOMenuChoice(""); setOMenuName(""); setOVariantName(""); }
                    }}
                    className={`flex-1 rounded-lg border px-2 py-1.5 text-xs font-semibold ${
                      oMenuType === tp ? "border-purple bg-purple text-white" : "border-mint-border bg-white text-ink-body"
                    }`}
                  >
                    {tp === "bundle" ? "Bundle" : tp === "product" ? "Produk" : "Manual"}
                  </button>
                ))}
              </div>

              {oMenuType === "bundle" && bundles.length > 0 && (
                <Select
                  value={oMenuChoice}
                  onChange={(e) => applySelectedMenu("bundle", e.target.value)}
                  className="w-full min-h-[38px] text-xs"
                >
                  {bundles.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} (Awal {formatCurrency(b.costPrice)} → Reseller {formatCurrency(b.price)})
                    </option>
                  ))}
                </Select>
              )}

              {oMenuType === "product" && products.length > 0 && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Select
                    value={oMenuChoice}
                    onChange={(e) => {
                      const p = products.find((x) => x.id === e.target.value);
                      applySelectedMenu("product", e.target.value, p?.variants[0]?.id ?? "");
                    }}
                    className="w-full min-h-[38px] text-xs"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </Select>
                  {activeProductObj && activeProductObj.variants.length > 0 && (
                    <Select
                      value={oVariantId}
                      onChange={(e) => applySelectedMenu("product", oMenuChoice, e.target.value)}
                      className="w-full min-h-[38px] text-xs"
                    >
                      <option value="">Tanpa varian</option>
                      {activeProductObj.variants.map((v) => (
                        <option key={v.id} value={v.id}>{v.name}</option>
                      ))}
                    </Select>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Nama Menu *</label>
              <Input value={oMenuName} onChange={(e) => setOMenuName(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Varian / Keterangan Isi</label>
              <Input value={oVariantName} onChange={(e) => setOVariantName(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Qty *</label>
              <Input type="number" min={1} value={oQty} onChange={(e) => setOQty(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Harga Awal (Rp) *</label>
              <Input type="number" min={0} value={oCost} onChange={(e) => setOCost(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Harga Reseller (Rp) *</label>
              <Input type="number" min={0} value={oPrice} onChange={(e) => setOPrice(e.target.value)} />
            </div>
          </div>

          <div className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${estProfit >= 0 ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>
            Total Jual: {formatCurrency(Number(oPrice || 0) * estQty)} · Estimasi Untung:{" "}
            {estProfit >= 0 ? "+" : ""}
            {formatCurrency(estProfit)}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Status</label>
              <Select value={oStatusId} onChange={(e) => setOStatusId(e.target.value)} className="w-full">
                {statuses.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Catatan</label>
              <Input value={oNote} onChange={(e) => setONote(e.target.value)} placeholder="Opsional..." />
            </div>
          </div>
        </form>
      </Modal>

      {/* Kelola Status dengan Warna Modal */}
      <Modal
        open={statusModalOpen}
        title="Kelola Status & Warna"
        onClose={() => setStatusModalOpen(false)}
        footer={
          <Button variant="secondary" onClick={() => setStatusModalOpen(false)}>Selesai</Button>
        }
      >
        <div className="space-y-3">
          <div className="space-y-2">
            {statuses.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-mint-border bg-mint-soft p-2.5">
                <input
                  type="color"
                  value={s.color}
                  aria-label={`Warna ${s.label}`}
                  onChange={(e) => void handleUpdateStatus(s.id, { color: e.target.value })}
                  className="h-8 w-8 shrink-0 cursor-pointer rounded border border-mint-border bg-white p-0.5"
                />
                <Input
                  defaultValue={s.label}
                  onBlur={(e) => {
                    if (e.target.value.trim() && e.target.value.trim() !== s.label) {
                      void handleUpdateStatus(s.id, { label: e.target.value.trim() });
                    }
                  }}
                  className="min-h-[34px] min-w-[110px] flex-1 text-xs font-semibold"
                />
                <Select
                  value={s.paymentBucket ?? "unpaid"}
                  aria-label={`Kelompok pembayaran ${s.label}`}
                  onChange={(e) => void handleUpdateStatus(s.id, { paymentBucket: e.target.value as PaymentBucket })}
                  className="min-h-[34px] min-w-[128px] py-1 text-[11px] font-semibold"
                >
                  <option value="paid">Sudah Bayar</option>
                  <option value="unpaid">Belum Bayar</option>
                  <option value="ignored">Diabaikan/Batal</option>
                </Select>
                <button
                  type="button"
                  onClick={() => void handleDeleteStatus(s.id, s.label)}
                  className="rounded-md p-1.5 text-red-700 hover:bg-red-50"
                  aria-label={`Hapus status ${s.label}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddStatus} className="space-y-2.5 rounded-xl border border-dashed border-purple-border bg-purple-soft/50 p-3.5">
            <p className="text-xs font-bold uppercase tracking-wide text-purple">Tambah Status Baru</p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="color"
                value={newStsColor}
                onChange={(e) => setNewStsColor(e.target.value)}
                className="h-9 w-9 shrink-0 cursor-pointer rounded border border-mint-border bg-white p-0.5"
              />
              <Input
                value={newStsLabel}
                onChange={(e) => setNewStsLabel(e.target.value)}
                placeholder="Nama status (mis: Siap Kirim)"
                className="min-h-[36px] min-w-[120px] flex-1 text-xs"
              />
              <Select
                value={newStsBucket}
                onChange={(e) => setNewStsBucket(e.target.value as PaymentBucket)}
                className="min-h-[36px] min-w-[120px] py-1 text-xs font-semibold"
              >
                <option value="paid">{BUCKET_LABELS.paid}</option>
                <option value="unpaid">{BUCKET_LABELS.unpaid}</option>
                <option value="ignored">{BUCKET_LABELS.ignored}</option>
              </Select>
              <Button type="submit" variant="primary" size="sm">
                <Plus className="h-3.5 w-3.5" /> Tambah
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setNewStsColor(hex)}
                  aria-label={`Pilih warna ${hex}`}
                  className={`h-5 w-5 rounded-full border-2 ${
                    newStsColor.toLowerCase() === hex.toLowerCase() ? "border-ink scale-110" : "border-white"
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </form>
        </div>
      </Modal>

      {/* Bulk Rematch Menu / Harga Modal */}
      <Modal
        open={bulkMenuOpen}
        title={`Cocokkan Menu & Harga (${selectedCount} pesanan)`}
        onClose={() => setBulkMenuOpen(false)}
        footer={
          <>
            <Button variant="outline" onClick={() => setBulkMenuOpen(false)}>Batal</Button>
            <Button variant="primary" onClick={handleBulkMenuSubmit}>
              Terapkan ke {selectedCount} Pesanan
            </Button>
          </>
        }
      >
        <form onSubmit={handleBulkMenuSubmit} className="space-y-3.5">
          <p className="rounded-xl bg-purple-soft p-3 text-xs text-purple">
            Cocokkan <strong>{selectedCount} pesanan terpilih</strong> sekaligus ke menu &amp; harga yang benar. Rekap penjumlahan &amp; keuntungan akan langsung dihitung ulang.
          </p>

          <div className="space-y-2 rounded-xl border border-mint-border bg-mint-soft p-3">
            <div className="flex gap-1.5">
              {(["product", "bundle", "custom"] as const).map((tp) => (
                <button
                  key={tp}
                  type="button"
                  onClick={() => {
                    if (tp === "bundle" && bundles[0]) applyBulkMenuChoice("bundle", bundles[0].id);
                    else if (tp === "product" && products[0]) applyBulkMenuChoice("product", products[0].id, products[0].variants[0]?.id ?? "");
                    else { setBmType("custom"); setBmChoice(""); setBmVariantId(""); }
                  }}
                  className={`flex-1 rounded-lg border px-2 py-1.5 text-xs font-semibold ${
                    bmType === tp ? "border-purple bg-purple text-white" : "border-mint-border bg-white text-ink-body"
                  }`}
                >
                  {tp === "product" ? "Produk" : tp === "bundle" ? "Bundle" : "Manual"}
                </button>
              ))}
            </div>

            {bmType === "bundle" && bundles.length > 0 && (
              <Select
                value={bmChoice}
                onChange={(e) => applyBulkMenuChoice("bundle", e.target.value)}
                className="min-h-[38px] w-full text-xs"
              >
                {bundles.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} (Awal {formatCurrency(b.costPrice)} → Reseller {formatCurrency(b.price)})
                  </option>
                ))}
              </Select>
            )}

            {bmType === "product" && products.length > 0 && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Select
                  value={bmChoice}
                  onChange={(e) => {
                    const p = products.find((x) => x.id === e.target.value);
                    applyBulkMenuChoice("product", e.target.value, p?.variants[0]?.id ?? "");
                  }}
                  className="min-h-[38px] w-full text-xs"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </Select>
                {bmProductObj && bmProductObj.variants.length > 0 && (
                  <Select
                    value={bmVariantId}
                    onChange={(e) => applyBulkMenuChoice("product", bmChoice, e.target.value)}
                    className="min-h-[38px] w-full text-xs"
                  >
                    <option value="">Tanpa varian</option>
                    {bmProductObj.variants.map((v) => (
                      <option key={v.id} value={v.id}>{v.name}</option>
                    ))}
                  </Select>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Nama Menu *</label>
              <Input value={bmName} onChange={(e) => setBmName(e.target.value)} placeholder="Contoh: Donuts" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Varian</label>
              <Input value={bmVariantName} onChange={(e) => setBmVariantName(e.target.value)} placeholder="Contoh: Cokelat" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Harga Awal / unit (Rp) *</label>
              <Input type="number" min={0} value={bmCost} onChange={(e) => setBmCost(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Harga Reseller / unit (Rp) *</label>
              <Input type="number" min={0} value={bmPrice} onChange={(e) => setBmPrice(e.target.value)} />
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-mint-border bg-white p-3 text-xs">
            <label className="flex cursor-pointer items-center gap-2 font-medium text-ink">
              <input
                type="checkbox"
                checked={bmUpdateQty}
                onChange={(e) => setBmUpdateQty(e.target.checked)}
                className="h-4 w-4 accent-purple"
              />
              Ubah jumlah (Qty) semua pesanan terpilih
            </label>
            {bmUpdateQty && (
              <Input type="number" min={1} value={bmQty} onChange={(e) => setBmQty(e.target.value)} className="min-h-[34px] w-28 text-xs" />
            )}

            <label className="flex cursor-pointer items-center gap-2 font-medium text-ink">
              <input
                type="checkbox"
                checked={bmSaveAlias}
                onChange={(e) => setBmSaveAlias(e.target.checked)}
                className="h-4 w-4 accent-purple"
              />
              Simpan nama lama sebagai alias (agar impor berikutnya otomatis cocok)
            </label>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingOrder)}
        title="Hapus Pesanan?"
        message={`Hapus pesanan milik "${deletingOrder?.buyerName}" (${deletingOrder?.qty}× ${deletingOrder?.menuName}) secara permanen?`}
        confirmLabel="Ya, Hapus"
        onClose={() => setDeletingOrder(null)}
        onConfirm={async () => {
          if (!deletingOrder) return;
          await apiFetch(`/api/orders/${deletingOrder.id}`, { method: "DELETE" });
          showToast("Pesanan berhasil dihapus.");
          await loadOrders();
        }}
      />

      <ConfirmDialog
        open={bulkDelOpen}
        title="Hapus Pesanan Terpilih?"
        message={`Hapus ${selectedCount} pesanan yang dicentang secara permanen? Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel="Ya, Hapus Semua"
        onClose={() => setBulkDelOpen(false)}
        onConfirm={handleBulkDelete}
      />
    </div>
  );
}
