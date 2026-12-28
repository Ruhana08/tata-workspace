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
}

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

  // WhatsApp paste state
  const [waText, setWaText] = useState("");

  // Smart-matched preview state (shared by Excel & WhatsApp!)
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [smartItems, setSmartItems] = useState<SmartItem[]>([]);
  const [sourceLabel, setSourceLabel] = useState("");
  const [targetStatusId, setTargetStatusId] = useState(
    statuses.find((s) => s.isDefault)?.id ?? statuses[0]?.id ?? ""
  );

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
      }>(`/api/subprojects/${subprojectId}/orders/smart-preview`, {
        method: "POST",
        body: fd,
      });
      setFileName(res.fileName);
      setSheets(res.sheets);
      setSheetIdx(0);
      setCatalog(res.catalog);
      setColMap(res.sheets[0].suggestedMap);
      showToast(`File "${res.fileName}" terbaca. Pastikan kolom Menu/Varian sudah sesuai lalu klik Cocokkan Menu.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membaca file.");
    } finally {
      setLoading(false);
    }
  };

  const runExcelSmartMatch = async () => {
    const sheet = sheets[sheetIdx];
    if (!sheet) return;
    if (!colMap.menuCol) {
      setError("Pilih kolom yang berisi nama Menu / Varian terlebih dahulu.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ items: Omit<SmartItem, "included">[]; catalog: CatalogItem[] }>(
        `/api/subprojects/${subprojectId}/orders/smart-preview`,
        {
          method: "POST",
          body: JSON.stringify({ mode: "rows", rows: sheet.rows, columnMap: colMap }),
        }
      );
      setCatalog(res.catalog);
      setSmartItems(res.items.map((it) => ({ ...it, included: true })));
      setSourceLabel(`${fileName} (${sheet.sheetName})`);
      showToast(`${res.items.length} item pesanan terdeteksi. Periksa kecocokan menu di bawah.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mencocokkan menu.");
    } finally {
      setLoading(false);
    }
  };

  const runWhatsAppParse = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ items: Omit<SmartItem, "included">[]; catalog: CatalogItem[] }>(
        `/api/subprojects/${subprojectId}/orders/smart-preview`,
        {
          method: "POST",
          body: JSON.stringify({ mode: "paste", text: waText }),
        }
      );
      setCatalog(res.catalog);
      setSmartItems(res.items.map((it) => ({ ...it, included: true })));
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

  const openQuickAdd = (item: SmartItem) => {
    setQuickModal({ item });
    setQMenuName(item.menuName || item.rawText);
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
      const res = await apiFetch<{ inserted: number; aliasesSaved: number; totalProfit: number }>(
        `/api/subprojects/${subprojectId}/orders/smart-commit`,
        {
          method: "POST",
          body: JSON.stringify({
            sourceLabel: sourceLabel || "Import Pesanan",
            statusId: targetStatusId || null,
            items: selected.map((i) => ({
              buyerName: i.buyerName,
              phone: i.phone,
              rawText: i.rawText,
              menuType: i.menuType,
              menuId: i.menuId,
              menuName: i.menuName,
              variantId: i.variantId,
              variantName: i.variantName,
              qty: i.qty,
              unitCost: i.unitCost,
              unitPrice: i.unitPrice,
              note: i.note,
              saveAlias: true,
            })),
          }),
        }
      );
      showToast(
        `${res.inserted} pesanan tersimpan ke Rekap (estimasi untung +${formatCurrency(res.totalProfit)})${
          res.aliasesSaved > 0 ? ` · ${res.aliasesSaved} alias diingat otomatis.` : "."
        }`
      );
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
  const selectedSmart = smartItems.filter((i) => i.included);
  const unmatchedCount = selectedSmart.filter((i) => !i.matched).length;
  const matchedCount = selectedSmart.filter((i) => i.matched).length;
  const estTotalProfit = selectedSmart.reduce((s, i) => s + (i.unitPrice - i.unitCost) * i.qty, 0);

  return (
    <div className="space-y-5">
      {/* 3 Clear Entry Choices */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {[
          {
            key: "excel" as const,
            title: "Import Excel / CSV",
            desc: "Unggah file rekap Google Form / spreadsheet lalu cocokkan menu otomatis.",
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
              className={`flex items-start gap-3.5 rounded-2xl border p-4 text-left transition ${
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
                  Setelah dibaca, Anda cukup pilih kolom mana yang berisi Menu/Varian — tidak perlu impor semua kolom sampah.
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
                {[
                  { key: "buyerCol" as const, label: "Nama Pembeli" },
                  { key: "phoneCol" as const, label: "No. HP / WA" },
                  { key: "menuCol" as const, label: "Menu / Varian *" },
                  { key: "qtyCol" as const, label: "Jumlah (Qty)" },
                  { key: "noteCol" as const, label: "Catatan / Divisi" },
                ].map((f) => (
                  <div key={f.key} className="space-y-1">
                    <label className="text-[11.5px] font-bold text-ink-secondary">{f.label}</label>
                    <Select
                      value={colMap[f.key]}
                      onChange={(e) => setColMap((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      className="min-h-[36px] w-full text-xs"
                    >
                      <option value="">— Lewati —</option>
                      {activeSheet.headers.map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </Select>
                  </div>
                ))}
              </div>

              <div className="flex justify-end">
                <Button variant="secondary" disabled={loading || !colMap.menuCol} onClick={runExcelSmartMatch}>
                  <Sparkles className="h-4 w-4" />
                  Cocokkan ke Daftar Menu
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* SOURCE B: PASTE CHAT WHATSAPP */}
      {source === "whatsapp" && (
        <Card className="space-y-3">
          <div>
            <h3 className="text-base font-bold text-ink">Tempel Pesanan dari Chat WhatsApp</h3>
            <p className="text-xs text-ink-secondary">
              Satu pembeli per baris. Format bebas, contoh: <code>Nadia - Paket Mix 2, Matcha 1</code> atau{" "}
              <code>Bima (08123456789): 2x Paket 6</code>
            </p>
          </div>
          <form onSubmit={runWhatsAppParse} className="space-y-3">
            <Textarea
              rows={5}
              value={waText}
              onChange={(e) => setWaText(e.target.value)}
              placeholder={"Nadia - Paket Mix 2, Matcha 1\nBima 08123456789: 1x Paket 6 Donuts\nCitra - Cokelat 3, Strawberry 2"}
            />
            <div className="flex justify-end">
              <Button type="submit" variant="primary" disabled={loading || !waText.trim()}>
                <Sparkles className="h-4 w-4" />
                {loading ? "Menganalisis..." : "Pecah & Cocokkan Otomatis"}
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
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-mint-border px-5 py-4">
            <div>
              <h3 className="text-base font-bold text-ink">
                Periksa Hasil Pencocokan Menu ({selectedSmart.length} item)
              </h3>
              <p className="text-xs text-ink-secondary">
                Sekali Anda cocokkan atau tambahkan menu baru, sistem akan mengingat aliasnya untuk impor berikutnya.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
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
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-mint-border bg-mint-soft text-xs font-bold text-ink-secondary">
                  <th className="w-10 px-3 py-2.5 text-center">✓</th>
                  <th className="px-3 py-2.5">Pembeli</th>
                  <th className="px-3 py-2.5">Teks Asli</th>
                  <th className="min-w-[230px] px-3 py-2.5">Cocokkan ke Daftar Menu</th>
                  <th className="w-20 px-3 py-2.5 text-right">Qty</th>
                  <th className="w-28 px-3 py-2.5 text-right">Awal (Rp)</th>
                  <th className="w-28 px-3 py-2.5 text-right">Reseller (Rp)</th>
                  <th className="px-3 py-2.5 text-right">Untung</th>
                </tr>
              </thead>
              <tbody>
                {smartItems.map((it) => {
                  const rowProfit = (it.unitPrice - it.unitCost) * it.qty;
                  return (
                    <tr
                      key={it.tempId}
                      className={`border-b border-mint-border last:border-0 ${
                        !it.included ? "bg-slate-50 opacity-50" : !it.matched ? "bg-amber-50/70" : "bg-white"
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
                      <td className="px-3 py-2 font-semibold text-ink">{it.buyerName}</td>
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
                      </td>
                      <td className="px-3 py-2 text-right">
                        <Input
                          type="number"
                          min={1}
                          value={it.qty}
                          onChange={(e) =>
                            setSmartItems((prev) =>
                              prev.map((x) =>
                                x.tempId === it.tempId ? { ...x, qty: Math.max(1, Number(e.target.value || 1)) } : x
                              )
                            )
                          }
                          className="min-h-[32px] w-16 text-right text-xs"
                        />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <Input
                          type="number"
                          min={0}
                          value={it.unitCost}
                          onChange={(e) =>
                            setSmartItems((prev) =>
                              prev.map((x) =>
                                x.tempId === it.tempId ? { ...x, unitCost: Number(e.target.value || 0) } : x
                              )
                            )
                          }
                          className="min-h-[32px] w-24 text-right text-xs"
                        />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <Input
                          type="number"
                          min={0}
                          value={it.unitPrice}
                          onChange={(e) =>
                            setSmartItems((prev) =>
                              prev.map((x) =>
                                x.tempId === it.tempId ? { ...x, unitPrice: Number(e.target.value || 0) } : x
                              )
                            )
                          }
                          className="min-h-[32px] w-24 text-right text-xs"
                        />
                      </td>
                      <td className={`px-3 py-2 text-right font-bold whitespace-nowrap ${rowProfit >= 0 ? "text-green-700" : "text-red-700"}`}>
                        {rowProfit >= 0 ? "+" : ""}
                        {formatCurrency(rowProfit)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-mint-border bg-mint-soft px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-ink-secondary">Status awal:</span>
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
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setSmartItems([])}>
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </Button>
              <Button variant="primary" disabled={loading || selectedSmart.length === 0} onClick={handleCommitSmart}>
                Simpan {selectedSmart.length} Pesanan ke Rekap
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
