"use client";

import React, { useRef, useState } from "react";
import {
  FileSpreadsheet,
  MessageSquareText,
  Plus,
  Sparkles,
  Upload,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  RotateCcw,
  RefreshCw,
  UserCheck,
  UserPlus,
  HelpCircle,
} from "lucide-react";
import { apiFetch, formatCurrency } from "@/lib/format";
import type { StatusDTO } from "@/lib/types";
import { useToast } from "./Toast";
import { Badge, Button, Card, Input, Modal, Select, Textarea } from "./ui";

interface CatalogItem {
  catalogKey: string;
  menuType: "product" | "bundle";
  menuId: string;
  menuName: string;
  variantId: string | null;
  variantName: string | null;
  displayLabel: string;
  unitCost: number;
  unitPrice: number;
}

interface ExistingOrderLite {
  id: string;
  buyerName: string;
  phone: string;
  menuName: string;
  variantName: string | null;
  qty: number;
  unitCost: number;
  unitPrice: number;
  statusId: string | null;
  statusLabel: string | null;
  statusColor: string | null;
  statusPaymentBucket: "paid" | "unpaid" | "ignored";
}

interface BuyerMatchInfo {
  orderId: string | null;
  confidence: "phone" | "name" | "fuzzy" | "none";
  matchedBuyerName: string | null;
  currentStatusLabel: string | null;
  currentPaymentBucket: "paid" | "unpaid" | "ignored" | null;
}

interface SheetPreview {
  sheetName: string;
  headers: string[];
  rowCount: number;
  rows: Record<string, string>[];
  suggestedMap: {
    buyerCol: string;
    phoneCol: string;
    menuCol: string;
    qtyCol: string;
    noteCol: string;
  };
}

interface SmartItem {
  tempId: string;
  included: boolean;
  skipAlias?: boolean;
  buyerName: string;
  phone: string;
  note: string;
  rawText: string;
  normalizedText: string;
  qty: number;
  matched: boolean;
  confidence: "alias" | "exact" | "fuzzy" | "none";
  catalogKey: string | null;
  menuType: "product" | "bundle" | "custom";
  menuId: string | null;
  menuName: string;
  variantId: string | null;
  variantName: string | null;
  unitCost: number;
  unitPrice: number;
  existingMatch?: BuyerMatchInfo;
  // User-confirmed link to an existing order ID (null = insert as new)
  linkedOrderId: string | null;
}

const FIXED_PREFIX = "FIXED::";

export function SubprojectOrderIntakeTab({
  subprojectId,
  statuses,
  canEdit,
  onCompleted,
  onGoToMenu,
}: {
  subprojectId: string;
  statuses: StatusDTO[];
  canEdit: boolean;
  onCompleted: () => Promise<void>;
  onGoToMenu: () => void;
}) {
  const { showToast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [source, setSource] = useState<"excel" | "whatsapp" | "manual">("excel");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Excel upload + column picker state
  const [fileName, setFileName] = useState("");
  const [sheets, setSheets] = useState<SheetPreview[]>([]);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [colMap, setColMap] = useState({ buyerCol: "", phoneCol: "", menuCol: "", qtyCol: "", noteCol: "" });

  // Anti-duplicate import mode
  const [importMode, setImportMode] = useState<"insert" | "upsert">("insert");
  const [existingOrders, setExistingOrders] = useState<ExistingOrderLite[]>([]);
  const [updateMenuOnMatch, setUpdateMenuOnMatch] = useState(false);

  // WhatsApp paste state
  const [waText, setWaText] = useState("");

  // Smart-matched preview state (shared by Excel & WhatsApp!)
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [smartItems, setSmartItems] = useState<SmartItem[]>([]);
  const [sourceLabel, setSourceLabel] = useState("");
  const [targetStatusId, setTargetStatusId] = useState(
    statuses.find((s) => s.isDefault)?.id ?? statuses[0]?.id ?? ""
  );

  // Bulk menu toolbar state inside preview table
  const [bulkMenuKey, setBulkMenuKey] = useState("");

  // Quick-add menu modal (inline, without leaving this step!)
  const [quickModal, setQuickModal] = useState<{ item: SmartItem } | null>(null);
  const [qMenuName, setQMenuName] = useState("");
  const [qVarName, setQVarName] = useState("");
  const [qCost, setQCost] = useState("0");
  const [qPrice, setQPrice] = useState("0");

  // Manual quick form state
  const [mBuyer, setMBuyer] = useState("");
  const [mPhone, setMPhone] = useState("");
  const [mCatalogLoaded, setMCatalogLoaded] = useState(false);
  const [mKey, setMKey] = useState("");
  const [mQty, setMQty] = useState("1");
  const [mCost, setMCost] = useState("0");
  const [mPrice, setMPrice] = useState("0");
  const [mNote, setMNote] = useState("");

  const ensureCatalog = async () => {
    if (mCatalogLoaded && catalog.length > 0) return;
    const res = await apiFetch<{ catalog: CatalogItem[] }>(`/api/subprojects/${subprojectId}/catalog`);
    setCatalog(res.catalog);
    setMCatalogLoaded(true);
    if (res.catalog[0] && !mKey) {
      setMKey(res.catalog[0].catalogKey);
      setMCost(String(res.catalog[0].unitCost));
      setMPrice(String(res.catalog[0].unitPrice));
    }
  };

  if (!canEdit) {
    return (
      <Card className="py-10 text-center text-sm text-ink-secondary">
        Role <strong>Viewer</strong> hanya dapat melihat rekap dan daftar pesanan.
      </Card>
    );
  }

  const decorateItems = (
    rawItems: Omit<SmartItem, "included" | "linkedOrderId">[],
    skipAliasFlag = false
  ): SmartItem[] =>
    rawItems.map((it) => {
      const em = it.existingMatch;
      // Auto-link strong matches (phone or exact name); fuzzy also pre-suggested with yellow badge so user can verify!
      const autoLink = em && em.orderId ? em.orderId : null;
      return {
        ...it,
        included: true,
        skipAlias: skipAliasFlag,
        linkedOrderId: autoLink,
      };
    });

  const handleFileChange = async (file: File) => {
    setLoading(true);
    setError(null);
    setSmartItems([]);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch<{
        fileName: string;
        sheets: SheetPreview[];
        catalog: CatalogItem[];
        existingOrders: ExistingOrderLite[];
      }>(`/api/subprojects/${subprojectId}/orders/smart-preview`, {
        method: "POST",
        body: fd,
      });
      setFileName(res.fileName);
      setSheets(res.sheets);
      setSheetIdx(0);
      setCatalog(res.catalog);
      setExistingOrders(res.existingOrders ?? []);
      setColMap(res.sheets[0].suggestedMap);
      if (res.catalog[0] && !bulkMenuKey) {
        setBulkMenuKey(res.catalog[0].catalogKey);
      }
      // If subproject already has orders, keep insert available but remind user about anti-duplicate mode
      showToast(
        res.existingOrders && res.existingOrders.length > 0
          ? `File "${res.fileName}" terbaca. Ada ${res.existingOrders.length} pesanan lama — pilih "Update Data Lama" jika ingin anti-duplikat.`
          : `File "${res.fileName}" terbaca. Pilih kolom atau Tetapkan 1 Menu untuk semua baris.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membaca file.");
    } finally {
      setLoading(false);
    }
  };

  const runExcelSmartMatch = async () => {
    const sheet = sheets[sheetIdx];
    if (!sheet) return;
    const isFixed = colMap.menuCol.startsWith(FIXED_PREFIX);
    const fixedCatalogKey = isFixed ? colMap.menuCol.slice(FIXED_PREFIX.length) : "";
    const allowEmptyMenu = importMode === "upsert" && !colMap.menuCol;

    if (!isFixed && !colMap.menuCol && !allowEmptyMenu) {
      setError("Pilih kolom Menu / Varian, atau pilih opsi 'Tetapkan 1 Menu untuk Semua Baris'.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        items: Omit<SmartItem, "included" | "linkedOrderId">[];
        catalog: CatalogItem[];
        existingOrders: ExistingOrderLite[];
      }>(`/api/subprojects/${subprojectId}/orders/smart-preview`, {
        method: "POST",
        body: JSON.stringify({
          mode: "rows",
          rows: sheet.rows,
          columnMap: isFixed ? { ...colMap, menuCol: "" } : colMap,
          fixedCatalogKey: fixedCatalogKey || undefined,
          allowEmptyMenu,
        }),
      });
      setCatalog(res.catalog);
      setExistingOrders(res.existingOrders ?? []);
      if (res.catalog[0] && !bulkMenuKey) {
        setBulkMenuKey(res.catalog[0].catalogKey);
      }
      setSmartItems(decorateItems(res.items, isFixed || allowEmptyMenu));
      setSourceLabel(`${fileName} (${sheet.sheetName})`);
      showToast(`${res.items.length} baris siap diperiksa di bawah.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memproses baris spreadsheet.");
    } finally {
      setLoading(false);
    }
  };

  const runWhatsAppParse = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        items: Omit<SmartItem, "included" | "linkedOrderId">[];
        catalog: CatalogItem[];
        existingOrders: ExistingOrderLite[];
      }>(`/api/subprojects/${subprojectId}/orders/smart-preview`, {
        method: "POST",
        body: JSON.stringify({ mode: "paste", text: waText }),
      });
      setCatalog(res.catalog);
      setExistingOrders(res.existingOrders ?? []);
      if (res.catalog[0] && !bulkMenuKey) {
        setBulkMenuKey(res.catalog[0].catalogKey);
      }
      setSmartItems(decorateItems(res.items, false));
      setSourceLabel("Paste Chat WhatsApp");
      showToast(`${res.items.length} item berhasil dipecah dari teks chat.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memecah teks chat.");
    } finally {
      setLoading(false);
    }
  };

  const applyCatalogChoice = (tempId: string, catalogKey: string) => {
    const found = catalog.find((c) => c.catalogKey === catalogKey);
    if (!found) return;
    setSmartItems((prev) =>
      prev.map((it) =>
        it.tempId === tempId
          ? {
              ...it,
              matched: true,
              confidence: "exact",
              catalogKey: found.catalogKey,
              menuType: found.menuType,
              menuId: found.menuId,
              menuName: found.menuName,
              variantId: found.variantId,
              variantName: found.variantName,
              unitCost: found.unitCost,
              unitPrice: found.unitPrice,
            }
          : it
      )
    );
  };

  const applyCatalogToSameText = (sourceItem: SmartItem) => {
    const norm = sourceItem.normalizedText;
    if (!norm || !sourceItem.catalogKey) return;
    const found = catalog.find((c) => c.catalogKey === sourceItem.catalogKey);
    if (!found) return;
    let count = 0;
    setSmartItems((prev) =>
      prev.map((it) => {
        if (it.normalizedText === norm) {
          count += 1;
          return {
            ...it,
            matched: true,
            confidence: "exact",
            catalogKey: found.catalogKey,
            menuType: found.menuType,
            menuId: found.menuId,
            menuName: found.menuName,
            variantId: found.variantId,
            variantName: found.variantName,
            unitCost: sourceItem.unitCost,
            unitPrice: sourceItem.unitPrice,
          };
        }
        return it;
      })
    );
    showToast(`Menu "${found.displayLabel}" diterapkan ke ${count} baris dengan teks sama.`);
  };

  const applyBulkMenu = (scope: "checked" | "unmatched") => {
    const found = catalog.find((c) => c.catalogKey === bulkMenuKey);
    if (!found) {
      showToast("Pilih menu tujuan dulu di bar atas tabel.", "error");
      return;
    }
    let affected = 0;
    setSmartItems((prev) =>
      prev.map((it) => {
        const hit = scope === "checked" ? it.included : !it.matched;
        if (!hit) return it;
        affected += 1;
        return {
          ...it,
          matched: true,
          confidence: "exact",
          skipAlias: true, // Prevent polluting menu_aliases from unrelated text columns (e.g. Divisi)
          catalogKey: found.catalogKey,
          menuType: found.menuType,
          menuId: found.menuId,
          menuName: found.menuName,
          variantId: found.variantId,
          variantName: found.variantName,
          unitCost: found.unitCost,
          unitPrice: found.unitPrice,
        };
      })
    );
    showToast(
      `Menu "${found.displayLabel}" diterapkan ke ${affected} baris${
        scope === "unmatched" ? " belum dikenali" : " yang dicentang"
      }.`
    );
  };

  const uncheckAlreadyPaid = () => {
    let skipped = 0;
    setSmartItems((prev) =>
      prev.map((it) => {
        const target = it.linkedOrderId ? existingOrders.find((o) => o.id === it.linkedOrderId) : null;
        if (target && target.statusPaymentBucket === "paid" && it.included) {
          skipped += 1;
          return { ...it, included: false };
        }
        return it;
      })
    );
    showToast(
      skipped > 0
        ? `${skipped} baris yang sudah lunas dilepas centangnya.`
        : "Tidak ada baris cocok yang berstatus lunas."
    );
  };

  const openQuickAdd = (item: SmartItem) => {
    setQuickModal({ item });
    setQMenuName(item.menuName && item.menuName !== "(Belum dipilih)" ? item.menuName : item.rawText);
    setQVarName("");
    setQCost(String(item.unitCost || 0));
    setQPrice(String(item.unitPrice || 0));
  };

  const handleQuickCreateMenu = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickModal) return;
    try {
      const res = await apiFetch<{ item: CatalogItem }>(
        `/api/subprojects/${subprojectId}/quick-menu`,
        {
          method: "POST",
          body: JSON.stringify({
            menuName: qMenuName.trim(),
            variantName: qVarName.trim(),
            costPrice: Number(qCost || 0),
            resellerPrice: Number(qPrice || 0),
            aliasText: quickModal.item.normalizedText || quickModal.item.rawText,
          }),
        }
      );
      const created = res.item;
      setCatalog((prev) => [...prev, created]);
      setBulkMenuKey(created.catalogKey);

      // Auto-apply to ALL matching unmatched rows in the preview!
      const targetNorm = quickModal.item.normalizedText;
      setSmartItems((prev) =>
        prev.map((it) =>
          it.tempId === quickModal.item.tempId ||
          (!it.matched && targetNorm && it.normalizedText === targetNorm)
            ? {
                ...it,
                matched: true,
                confidence: "alias",
                catalogKey: created.catalogKey,
                menuType: created.menuType,
                menuId: created.menuId,
                menuName: created.menuName,
                variantId: created.variantId,
                variantName: created.variantName,
                unitCost: created.unitCost,
                unitPrice: created.unitPrice,
              }
            : it
        )
      );
      setQuickModal(null);
      showToast(`"${created.displayLabel}" ditambahkan ke Daftar Menu & kamus alias disimpan.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menambah menu.", "error");
    }
  };

  const handleCommitSmart = async () => {
    const selected = smartItems.filter((i) => i.included);
    if (selected.length === 0) {
      setError("Centang minimal 1 pesanan untuk disimpan.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        inserted: number;
        updated: number;
        aliasesSaved: number;
        totalProfit: number;
      }>(`/api/subprojects/${subprojectId}/orders/smart-commit`, {
        method: "POST",
        body: JSON.stringify({
          sourceLabel: sourceLabel || "Import Pesanan",
          statusId: targetStatusId || null,
          importMode,
          updateMenuOnMatch,
          items: selected.map((i) => ({
            buyerName: i.buyerName,
            phone: i.phone,
            rawText: i.rawText,
            menuType: i.menuType,
            menuId: i.menuId,
            menuName: i.menuName || "(Tanpa Menu)",
            variantId: i.variantId,
            variantName: i.variantName,
            qty: i.qty,
            unitCost: i.unitCost,
            unitPrice: i.unitPrice,
            note: i.note,
            saveAlias: !i.skipAlias,
            matchedOrderId: importMode === "upsert" ? i.linkedOrderId : null,
          })),
        }),
      });

      const parts: string[] = [];
      if (res.updated > 0) parts.push(`${res.updated} pesanan lama diperbarui (anti-duplikat)`);
      if (res.inserted > 0) parts.push(`${res.inserted} pesanan baru ditambahkan`);
      if (res.aliasesSaved > 0) parts.push(`${res.aliasesSaved} alias diingat`);
      showToast(`Beres! ${parts.join(" · ")}.`);

      setSmartItems([]);
      setWaText("");
      await onCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan pesanan.");
    } finally {
      setLoading(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mBuyer.trim()) {
      setError("Nama pembeli wajib diisi.");
      return;
    }
    const chosen = catalog.find((c) => c.catalogKey === mKey);
    if (!chosen) {
      setError("Pilih menu terlebih dahulu (atau tambahkan di Langkah 1).");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await apiFetch(`/api/subprojects/${subprojectId}/orders`, {
        method: "POST",
        body: JSON.stringify({
          buyerName: mBuyer.trim(),
          phone: mPhone.trim(),
          menuType: chosen.menuType,
          menuId: chosen.menuId,
          menuName: chosen.menuName,
          variantId: chosen.variantId,
          variantName: chosen.variantName,
          qty: Math.max(1, Number(mQty || 1)),
          unitCost: Number(mCost || 0),
          unitPrice: Number(mPrice || 0),
          statusId: targetStatusId || null,
          note: mNote.trim(),
        }),
      });
      setMBuyer("");
      setMPhone("");
      setMQty("1");
      setMNote("");
      showToast("Pesanan ditambahkan dan langsung masuk ke Rekap.");
      await onCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan pesanan.");
    } finally {
      setLoading(false);
    }
  };

  const activeSheet = sheets[sheetIdx];
  const allIncluded = smartItems.length > 0 && smartItems.every((i) => i.included);
  const selectedSmart = smartItems.filter((i) => i.included);
  const unmatchedCount = selectedSmart.filter((i) => !i.matched).length;
  const matchedCount = selectedSmart.filter((i) => i.matched).length;
  const estTotalProfit = selectedSmart.reduce((s, i) => s + (i.unitPrice - i.unitCost) * i.qty, 0);

  const willUpdateCount =
    importMode === "upsert" ? selectedSmart.filter((i) => Boolean(i.linkedOrderId)).length : 0;
  const willInsertCount = selectedSmart.length - willUpdateCount;
  const fuzzyBuyerCount =
    importMode === "upsert"
      ? selectedSmart.filter((i) => i.existingMatch?.confidence === "fuzzy" && i.linkedOrderId).length
      : 0;
  const paidMatchCount =
    importMode === "upsert"
      ? smartItems.filter((i) => {
          const t = i.linkedOrderId ? existingOrders.find((o) => o.id === i.linkedOrderId) : null;
          return i.included && t && t.statusPaymentBucket === "paid";
        }).length
      : 0;

  const isFixedSelected = colMap.menuCol.startsWith(FIXED_PREFIX);
  const canRunExcelMatch =
    Boolean(activeSheet) && (isFixedSelected || Boolean(colMap.menuCol) || importMode === "upsert");

  return (
    <div className="space-y-5">
      {/* 3 Clear Entry Choices */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {[
          {
            key: "excel" as const,
            title: "Import Excel / CSV",
            desc: "Unggah daftar panitia atau rekap GForm — dukung Menu Tetap & Update Anti-Duplikat.",
            icon: FileSpreadsheet,
          },
          {
            key: "whatsapp" as const,
            title: "Paste Chat WhatsApp",
            desc: "Tempel daftar pesanan dari chat, sistem otomatis memecah nama, menu & qty.",
            icon: MessageSquareText,
          },
          {
            key: "manual" as const,
            title: "Input Manual Cepat",
            desc: "Tambah 1 pesanan — Harga Awal & Reseller otomatis terisi dari Daftar Menu.",
            icon: Plus,
          },
        ].map((card) => {
          const Icon = card.icon;
          const active = source === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => {
                setSource(card.key);
                setError(null);
                if (card.key === "manual") void ensureCatalog();
              }}
              className={`cdw-card-interactive flex items-start gap-3.5 rounded-2xl border p-4 text-left ${
                active
                  ? "border-purple bg-purple-soft shadow-xs"
                  : "border-mint-border bg-white hover:border-purple-border"
              }`}
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  active ? "bg-purple text-white" : "bg-mint-subtle text-purple"
                }`}
              >
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-ink">{card.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">{card.desc}</p>
              </div>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* SOURCE A: EXCEL / CSV */}
      {source === "excel" && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-dashed border-purple-border bg-mint-soft p-5">
            <div className="flex items-center gap-3.5">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-purple-soft text-purple">
                <FileSpreadsheet className="h-6 w-6" />
              </span>
              <div>
                <p className="text-sm font-bold text-ink">
                  {fileName || "Pilih file pesanan (.xlsx atau .csv)"}
                </p>
                <p className="text-xs text-ink-secondary">
                  Bisa untuk daftar panitia tanpa kolom menu (pakai <strong>Menu Tetap</strong>) atau file GForm susulan (<strong>Update Anti-Duplikat</strong>).
                </p>
              </div>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.csv"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFileChange(f);
              }}
            />
            <Button variant="primary" size="sm" disabled={loading} onClick={() => fileRef.current?.click()}>
              <Upload className="h-4 w-4" />
              {loading ? "Membaca..." : fileName ? "Ganti File" : "Pilih File"}
            </Button>
          </div>

          {activeSheet && (
            <div className="space-y-4 rounded-2xl border border-mint-border bg-white p-4">
              {/* Mode Simpan (Tambah Baru vs Update Data Lama Anti-Duplikat) */}
              <div className="space-y-2 rounded-xl border border-purple-border/70 bg-purple-soft/45 p-3.5">
                <p className="text-xs font-bold text-purple">Pilih Mode Impor</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setImportMode("insert")}
                    className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition ${
                      importMode === "insert"
                        ? "border-purple bg-white shadow-xs"
                        : "border-transparent bg-white/50 hover:bg-white"
                    }`}
                  >
                    <UserPlus className={`mt-0.5 h-4 w-4 shrink-0 ${importMode === "insert" ? "text-purple" : "text-ink-muted"}`} />
                    <div>
                      <p className="text-xs font-bold text-ink">Tambah sebagai pesanan baru</p>
                      <p className="text-[11px] text-ink-secondary">
                        Cocok untuk unggah daftar awal seluruh pembeli/panitia.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setImportMode("upsert")}
                    className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition ${
                      importMode === "upsert"
                        ? "border-purple bg-white shadow-xs"
                        : "border-transparent bg-white/50 hover:bg-white"
                    }`}
                  >
                    <RefreshCw className={`mt-0.5 h-4 w-4 shrink-0 ${importMode === "upsert" ? "text-purple" : "text-ink-muted"}`} />
                    <div>
                      <p className="text-xs font-bold text-ink">
                        Update data lama (Anti-Duplikat)
                        {existingOrders.length > 0 && (
                          <span className="ml-1.5 rounded-full bg-purple-soft px-1.5 py-0.5 text-[10px] font-bold text-purple">
                            {existingOrders.length} ada
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-ink-secondary">
                        Cocokkan file GForm ke nama/No. HP yang sudah ada agar tidak dobel.
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-ink">
                  Tentukan Kolom Penting ({activeSheet.rowCount} baris ditemukan)
                </h3>
                {sheets.length > 1 && (
                  <Select
                    value={sheetIdx}
                    onChange={(e) => {
                      const idx = Number(e.target.value);
                      setSheetIdx(idx);
                      setColMap(sheets[idx].suggestedMap);
                    }}
                    className="min-h-[34px] text-xs"
                  >
                    {sheets.map((s, i) => (
                      <option key={s.sheetName} value={i}>{s.sheetName}</option>
                    ))}
                  </Select>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="space-y-1">
                  <label className="text-[11.5px] font-bold text-ink-secondary">Nama Pembeli</label>
                  <Select
                    value={colMap.buyerCol}
                    onChange={(e) => setColMap((prev) => ({ ...prev, buyerCol: e.target.value }))}
                    className="min-h-[36px] w-full text-xs"
                  >
                    <option value="">— Lewati —</option>
                    {activeSheet.headers.map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-bold text-ink-secondary">No. HP / WA</label>
                  <Select
                    value={colMap.phoneCol}
                    onChange={(e) => setColMap((prev) => ({ ...prev, phoneCol: e.target.value }))}
                    className="min-h-[36px] w-full text-xs"
                  >
                    <option value="">— Lewati —</option>
                    {activeSheet.headers.map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-bold text-purple">
                    Menu / Varian {importMode === "upsert" ? "(Opsional)" : "*"}
                  </label>
                  <Select
                    value={colMap.menuCol}
                    onChange={(e) => setColMap((prev) => ({ ...prev, menuCol: e.target.value }))}
                    className="min-h-[36px] w-full border-purple-border text-xs font-semibold"
                  >
                    <option value="">
                      {importMode === "upsert" ? "— Lewati (pakai menu lama) —" : "— Pilih Kolom / Menu —"}
                    </option>
                    {catalog.length > 0 && (
                      <optgroup label="Tetapkan 1 Menu untuk Semua Baris">
                        {catalog.map((c) => (
                          <option key={`fixed-${c.catalogKey}`} value={`${FIXED_PREFIX}${c.catalogKey}`}>
                            Semua → {c.displayLabel}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="Ambil dari Kolom Spreadsheet">
                      {activeSheet.headers.map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </optgroup>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-bold text-ink-secondary">Jumlah (Qty)</label>
                  <Select
                    value={colMap.qtyCol}
                    onChange={(e) => setColMap((prev) => ({ ...prev, qtyCol: e.target.value }))}
                    className="min-h-[36px] w-full text-xs"
                  >
                    <option value="">— Lewati (default 1) —</option>
                    {activeSheet.headers.map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-bold text-ink-secondary">Catatan / Divisi</label>
                  <Select
                    value={colMap.noteCol}
                    onChange={(e) => setColMap((prev) => ({ ...prev, noteCol: e.target.value }))}
                    className="min-h-[36px] w-full text-xs"
                  >
                    <option value="">— Lewati —</option>
                    {activeSheet.headers.map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </Select>
                </div>
              </div>

              {isFixedSelected && (
                <p className="rounded-xl bg-mint-soft px-3 py-2 text-[11.5px] text-ink-body">
                  <strong>Mode Menu Tetap aktif:</strong> semua baris akan langsung diset ke menu pilihan tanpa memaksa memilih kolom Divisi dan tanpa menyimpan alias palsu.
                </p>
              )}

              <div className="flex justify-end">
                <Button variant="secondary" disabled={loading || !canRunExcelMatch} onClick={runExcelSmartMatch}>
                  <Sparkles className="h-4 w-4" />
                  {importMode === "upsert" ? "Cocokkan ke Data Lama" : "Cocokkan ke Daftar Menu"}
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* SOURCE B: PASTE CHAT WHATSAPP */}
      {source === "whatsapp" && (
        <Card className="space-y-4">
          <form onSubmit={runWhatsAppParse} className="space-y-3">
            <div>
              <h3 className="text-sm font-bold text-ink">Tempel Pesanan dari Chat WhatsApp</h3>
              <p className="mt-0.5 text-xs text-ink-secondary">
                Satu baris per pembeli. Contoh format: <code>Nadia - Paket Mix 2, Matcha 1</code> atau <code>Bima (08123456789): 2x Paket 6</code>
              </p>
            </div>
            <Textarea
              rows={6}
              value={waText}
              onChange={(e) => setWaText(e.target.value)}
              placeholder={"Nadia - Paket Mix 2, Matcha 1\nBima (08123456789): 2x Paket 6\nCitra - Strawberry 3"}
              className="font-mono text-xs"
            />
            <div className="flex justify-end">
              <Button type="submit" variant="secondary" disabled={loading || !waText.trim()}>
                <Sparkles className="h-4 w-4" />
                {loading ? "Memecah chat..." : "Pecah & Cocokkan Otomatis"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* SOURCE C: MANUAL QUICK FORM */}
      {source === "manual" && (
        <Card className="max-w-2xl space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-ink">Tambah 1 Pesanan Cepat</h3>
              <p className="text-xs text-ink-secondary">Harga Awal &amp; Harga Reseller otomatis terisi sesuai Daftar Menu.</p>
            </div>
            {catalog.length === 0 && (
              <Button variant="outlinePurple" size="sm" onClick={onGoToMenu}>
                Atur Menu Dulu
              </Button>
            )}
          </div>
          <form onSubmit={handleManualSubmit} className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink">Nama Pembeli *</label>
                <Input value={mBuyer} onChange={(e) => setMBuyer(e.target.value)} placeholder="Contoh: Raka" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink">No. HP / WA</label>
                <Input value={mPhone} onChange={(e) => setMPhone(e.target.value)} placeholder="0812..." />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Pilih Menu *</label>
              <Select
                value={mKey}
                onChange={(e) => {
                  setMKey(e.target.value);
                  const found = catalog.find((c) => c.catalogKey === e.target.value);
                  if (found) {
                    setMCost(String(found.unitCost));
                    setMPrice(String(found.unitPrice));
                  }
                }}
                className="w-full"
              >
                {catalog.length === 0 ? (
                  <option value="">Belum ada menu — tambah di Langkah 1</option>
                ) : (
                  catalog.map((c) => (
                    <option key={c.catalogKey} value={c.catalogKey}>
                      {c.displayLabel} (Awal {formatCurrency(c.unitCost)} → Reseller {formatCurrency(c.unitPrice)})
                    </option>
                  ))
                )}
              </Select>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink">Qty</label>
                <Input type="number" min={1} value={mQty} onChange={(e) => setMQty(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink">Harga Awal (Rp)</label>
                <Input type="number" min={0} value={mCost} onChange={(e) => setMCost(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink">Harga Reseller (Rp)</label>
                <Input type="number" min={0} value={mPrice} onChange={(e) => setMPrice(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink">Status Awal</label>
                <Select value={targetStatusId} onChange={(e) => setTargetStatusId(e.target.value)} className="w-full">
                  {statuses.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink">Catatan</label>
                <Input value={mNote} onChange={(e) => setMNote(e.target.value)} placeholder="Opsional..." />
              </div>
            </div>

            <Button type="submit" variant="primary" size="lg" className="w-full" disabled={loading || catalog.length === 0}>
              Simpan Pesanan ke Rekap
            </Button>
          </form>
        </Card>
      )}

      {/* SMART MATCH REVIEW TABLE (shown after Excel Match or WhatsApp Parse!) */}
      {smartItems.length > 0 && source !== "manual" && (
        <Card className="overflow-hidden p-0">
          {/* Header & Badges */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-mint-border px-5 py-4">
            <div>
              <h3 className="text-base font-bold text-ink">
                Periksa Hasil Pencocokan ({selectedSmart.length} dari {smartItems.length} baris)
              </h3>
              <p className="text-xs text-ink-secondary">
                {importMode === "upsert"
                  ? "Baris bertanda Cocok (Update) hanya memperbarui status pesanan lama — tidak menambah anggota atau tagihan ganda."
                  : "Cek cepat menu & harga sebelum disimpan. Gunakan bar di bawah untuk menerapkan 1 menu ke banyak baris sekaligus."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {importMode === "upsert" ? (
                <>
                  <Badge tone="success">
                    <UserCheck className="h-3.5 w-3.5" /> {willUpdateCount} update
                  </Badge>
                  {fuzzyBuyerCount > 0 && (
                    <Badge tone="warning">
                      <HelpCircle className="h-3.5 w-3.5" /> {fuzzyBuyerCount} mirip (cek)
                    </Badge>
                  )}
                  <Badge tone="purple">
                    <UserPlus className="h-3.5 w-3.5" /> {willInsertCount} baru
                  </Badge>
                </>
              ) : (
                <>
                  <Badge tone="success">
                    <CheckCircle2 className="h-3.5 w-3.5" /> {matchedCount} cocok
                  </Badge>
                  {unmatchedCount > 0 && (
                    <Badge tone="warning">
                      <AlertTriangle className="h-3.5 w-3.5" /> {unmatchedCount} belum dikenali
                    </Badge>
                  )}
                  <Badge tone="mango">
                    Estimasi Untung: +{formatCurrency(estTotalProfit)}
                  </Badge>
                </>
              )}
            </div>
          </div>

          {/* Bulk Menu Apply & Anti-Duplicate Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-purple-border bg-purple-soft/60 px-5 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-purple">Terapkan Massal:</span>
              <Select
                value={bulkMenuKey}
                onChange={(e) => setBulkMenuKey(e.target.value)}
                className="min-h-[34px] min-w-[180px] py-1 text-xs font-semibold"
              >
                {catalog.length === 0 ? (
                  <option value="">Belum ada menu</option>
                ) : (
                  catalog.map((c) => (
                    <option key={c.catalogKey} value={c.catalogKey}>
                      {c.displayLabel}
                    </option>
                  ))
                )}
              </Select>
              <Button
                variant="secondary"
                size="sm"
                disabled={catalog.length === 0 || selectedSmart.length === 0}
                onClick={() => applyBulkMenu("checked")}
              >
                Ke Dicentang ({selectedSmart.length})
              </Button>
              {unmatchedCount > 0 && (
                <Button
                  variant="outlinePurple"
                  size="sm"
                  disabled={catalog.length === 0}
                  onClick={() => applyBulkMenu("unmatched")}
                >
                  Hanya Belum Dikenali ({unmatchedCount})
                </Button>
              )}
            </div>

            {existingOrders.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setImportMode(importMode === "upsert" ? "insert" : "upsert")}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    importMode === "upsert"
                      ? "border-purple bg-purple text-white"
                      : "border-purple-border bg-white text-purple hover:bg-purple-soft"
                  }`}
                >
                  <RefreshCw className="h-3 w-3" />
                  {importMode === "upsert" ? "Anti-Duplikat: ON" : "Aktifkan Anti-Duplikat"}
                </button>
                {importMode === "upsert" && paidMatchCount > 0 && (
                  <button
                    type="button"
                    onClick={uncheckAlreadyPaid}
                    className="text-xs font-semibold text-purple hover:underline"
                  >
                    Lewati {paidMatchCount} sudah lunas
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-mint-border bg-mint-soft text-xs font-bold text-ink-secondary">
                  <th className="w-10 px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={allIncluded}
                      aria-label="Pilih semua baris"
                      onChange={(e) =>
                        setSmartItems((prev) => prev.map((x) => ({ ...x, included: e.target.checked })))
                      }
                      className="h-4 w-4 accent-purple"
                    />
                  </th>
                  <th className="px-3 py-2.5">Pembeli</th>
                  {importMode === "upsert" && (
                    <th className="min-w-[200px] px-3 py-2.5">Kecocokan Data Lama</th>
                  )}
                  <th className="px-3 py-2.5">Teks Asli</th>
                  <th className="min-w-[215px] px-3 py-2.5">Cocokkan ke Daftar Menu</th>
                  <th className="w-18 px-3 py-2.5 text-right">Qty</th>
                  <th className="w-26 px-3 py-2.5 text-right">Awal (Rp)</th>
                  <th className="w-26 px-3 py-2.5 text-right">Reseller (Rp)</th>
                  <th className="px-3 py-2.5 text-right">Untung</th>
                </tr>
              </thead>
              <tbody>
                {smartItems.map((it) => {
                  const rowProfit = (it.unitPrice - it.unitCost) * it.qty;
                  const em = it.existingMatch;
                  const linkedTarget = it.linkedOrderId
                    ? existingOrders.find((o) => o.id === it.linkedOrderId)
                    : null;
                  const isUpsertRow = importMode === "upsert" && Boolean(linkedTarget);
                  const menuDisabled = isUpsertRow && !updateMenuOnMatch;

                  return (
                    <tr
                      key={it.tempId}
                      className={`border-b border-mint-border last:border-0 ${
                        !it.included
                          ? "bg-slate-50 opacity-50"
                          : importMode === "upsert" && em?.confidence === "fuzzy" && it.linkedOrderId
                          ? "bg-amber-50/70"
                          : !isUpsertRow && !it.matched
                          ? "bg-amber-50/70"
                          : "bg-white"
                      }`}
                    >
                      <td className="px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={it.included}
                          onChange={(e) =>
                            setSmartItems((prev) =>
                              prev.map((x) => (x.tempId === it.tempId ? { ...x, included: e.target.checked } : x))
                            )
                          }
                          className="h-4 w-4 accent-purple"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <p className="font-semibold text-ink">{it.buyerName}</p>
                        {it.phone && <p className="text-[11px] text-ink-muted">{it.phone}</p>}
                      </td>

                      {importMode === "upsert" && (
                        <td className="px-3 py-2 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {linkedTarget ? (
                              <Badge tone={em?.confidence === "fuzzy" ? "warning" : "success"} className="text-[10px]">
                                {em?.confidence === "phone"
                                  ? "Cocok HP (Update)"
                                  : em?.confidence === "name"
                                  ? "Cocok Nama (Update)"
                                  : em?.confidence === "fuzzy"
                                  ? "Mirip (Cek dulu)"
                                  : "Terhubung (Update)"}
                              </Badge>
                            ) : (
                              <Badge tone="purple" className="text-[10px]">
                                Nama Baru (Insert)
                              </Badge>
                            )}
                            {linkedTarget?.statusLabel && (
                              <span className="text-[10.5px] text-ink-muted">
                                Saat ini: <strong>{linkedTarget.statusLabel}</strong>
                              </span>
                            )}
                          </div>
                          <Select
                            value={it.linkedOrderId ?? ""}
                            onChange={(e) =>
                              setSmartItems((prev) =>
                                prev.map((x) =>
                                  x.tempId === it.tempId ? { ...x, linkedOrderId: e.target.value || null } : x
                                )
                              )
                            }
                            className="min-h-[30px] w-full py-0.5 text-[11px]"
                          >
                            <option value="">+ Tambah sebagai pesanan baru</option>
                            {existingOrders.map((eo) => (
                              <option key={eo.id} value={eo.id}>
                                Update: {eo.buyerName} ({eo.statusLabel || "Tanpa Status"})
                              </option>
                            ))}
                          </Select>
                        </td>
                      )}

                      <td className="px-3 py-2">
                        <p className="font-medium text-ink-body">{it.rawText}</p>
                        <Badge
                          tone={
                            it.confidence === "alias"
                              ? "purple"
                              : it.confidence === "exact"
                              ? "success"
                              : it.confidence === "fuzzy"
                              ? "mint"
                              : "warning"
                          }
                          className="mt-1 text-[10px]"
                        >
                          {it.confidence === "alias"
                            ? "Alias tersimpan"
                            : it.confidence === "exact"
                            ? "Cocok tepat"
                            : it.confidence === "fuzzy"
                            ? "Mirip"
                            : "Belum dikenali"}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 space-y-1">
                        {menuDisabled ? (
                          <div className="rounded-lg border border-mint-border bg-mint-soft px-2.5 py-1.5 text-[11.5px] text-ink-secondary">
                            Pakai menu lama: <strong className="text-ink">{linkedTarget?.menuName}</strong>
                            {linkedTarget?.variantName ? ` (${linkedTarget.variantName})` : ""}
                          </div>
                        ) : (
                          <>
                            <Select
                              value={it.catalogKey ?? ""}
                              onChange={(e) => applyCatalogChoice(it.tempId, e.target.value)}
                              className="min-h-[34px] w-full text-xs"
                            >
                              <option value="">— Pilih Menu —</option>
                              {catalog.map((c) => (
                                <option key={c.catalogKey} value={c.catalogKey}>
                                  {c.displayLabel}
                                </option>
                              ))}
                            </Select>
                            {!it.matched && (
                              <button
                                type="button"
                                onClick={() => openQuickAdd(it)}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-purple hover:underline"
                              >
                                <Plus className="h-3 w-3" /> Jadikan Menu Baru (+ Simpan Alias)
                              </button>
                            )}
                            {it.catalogKey && (() => {
                              const sameCount = it.normalizedText
                                ? smartItems.filter((x) => x.normalizedText === it.normalizedText).length
                                : 0;
                              if (sameCount < 2) return null;
                              return (
                                <button
                                  type="button"
                                  onClick={() => applyCatalogToSameText(it)}
                                  className="block text-[11px] font-semibold text-purple hover:underline"
                                >
                                  Terapkan ke {sameCount} baris teks sama
                                </button>
                              );
                            })()}
                          </>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <Input
                          type="number"
                          min={1}
                          disabled={menuDisabled}
                          value={it.qty}
                          onChange={(e) =>
                            setSmartItems((prev) =>
                              prev.map((x) =>
                                x.tempId === it.tempId ? { ...x, qty: Math.max(1, Number(e.target.value || 1)) } : x
                              )
                            )
                          }
                          className="min-h-[32px] w-16 text-right text-xs disabled:bg-slate-50"
                        />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <Input
                          type="number"
                          min={0}
                          disabled={menuDisabled}
                          value={it.unitCost}
                          onChange={(e) =>
                            setSmartItems((prev) =>
                              prev.map((x) =>
                                x.tempId === it.tempId ? { ...x, unitCost: Number(e.target.value || 0) } : x
                              )
                            )
                          }
                          className="min-h-[32px] w-24 text-right text-xs disabled:bg-slate-50"
                        />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <Input
                          type="number"
                          min={0}
                          disabled={menuDisabled}
                          value={it.unitPrice}
                          onChange={(e) =>
                            setSmartItems((prev) =>
                              prev.map((x) =>
                                x.tempId === it.tempId ? { ...x, unitPrice: Number(e.target.value || 0) } : x
                              )
                            )
                          }
                          className="min-h-[32px] w-24 text-right text-xs disabled:bg-slate-50"
                        />
                      </td>
                      <td className={`px-3 py-2 text-right font-bold whitespace-nowrap ${rowProfit >= 0 ? "text-green-700" : "text-red-700"}`}>
                        {menuDisabled ? (
                          <span className="text-[11px] font-medium text-ink-muted">Tetap</span>
                        ) : (
                          <>
                            {rowProfit >= 0 ? "+" : ""}
                            {formatCurrency(rowProfit)}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-mint-border bg-mint-soft px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-ink-secondary">
                  {importMode === "upsert" ? "Status tujuan:" : "Status awal:"}
                </span>
                <Select
                  value={targetStatusId}
                  onChange={(e) => setTargetStatusId(e.target.value)}
                  className="min-h-[34px] min-w-[140px] py-1 text-xs font-semibold"
                >
                  {statuses.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </Select>
              </div>
              {importMode === "upsert" && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11.5px] font-medium text-ink-body">
                  <input
                    type="checkbox"
                    checked={updateMenuOnMatch}
                    onChange={(e) => setUpdateMenuOnMatch(e.target.checked)}
                    className="h-3.5 w-3.5 accent-purple"
                  />
                  Ikut timpa menu &amp; harga lama
                </label>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setSmartItems([])}>
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </Button>
              <Button variant="primary" disabled={loading || selectedSmart.length === 0} onClick={handleCommitSmart}>
                {importMode === "upsert"
                  ? `Update ${willUpdateCount} · Tambah ${willInsertCount} Pesanan`
                  : `Simpan ${selectedSmart.length} Pesanan ke Rekap`}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Quick Add Menu Modal (with automatic alias binding!) */}
      <Modal
        open={Boolean(quickModal)}
        title="Jadikan Menu Baru & Simpan Alias"
        onClose={() => setQuickModal(null)}
        footer={
          <>
            <Button variant="outline" onClick={() => setQuickModal(null)}>Batal</Button>
            <Button variant="primary" onClick={handleQuickCreateMenu}>Simpan Menu</Button>
          </>
        }
      >
        <form onSubmit={handleQuickCreateMenu} className="space-y-3.5">
          <p className="rounded-xl bg-purple-soft p-3 text-xs text-purple">
            Teks <strong>&ldquo;{quickModal?.item.rawText}&rdquo;</strong> akan otomatis diingat sebagai alias untuk menu ini pada impor berikutnya.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Nama Menu *</label>
              <Input value={qMenuName} onChange={(e) => setQMenuName(e.target.value)} placeholder="Mis: Donuts" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Varian (opsional)</label>
              <Input value={qVarName} onChange={(e) => setQVarName(e.target.value)} placeholder="Mis: Tiramisu" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Harga Awal / Modal (Rp) *</label>
              <Input type="number" min={0} value={qCost} onChange={(e) => setQCost(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink">Harga Reseller / Jual (Rp) *</label>
              <Input type="number" min={0} value={qPrice} onChange={(e) => setQPrice(e.target.value)} />
            </div>
          </div>
          <div className="rounded-xl bg-green-50 px-3 py-2 text-xs font-semibold text-green-800">
            Untung per unit: +{formatCurrency(Number(qPrice || 0) - Number(qCost || 0))}
          </div>
        </form>
      </Modal>
    </div>
  );
}
