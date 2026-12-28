"use client";

import React, { useState } from "react";
import { Plus, Trash2, Package, Layers, Pencil } from "lucide-react";
import { apiFetch, formatCurrency } from "@/lib/format";
import type { BundleDTO, BundleItemDTO, ProductDTO } from "@/lib/types";
import { useToast } from "./Toast";
import { Badge, Button, Card, ConfirmDialog, Input, Modal, Select } from "./ui";

export function SubprojectProductsTab({
  subprojectId,
  canManage,
  products,
  bundles,
  onReload,
}: {
  subprojectId: string;
  canManage: boolean;
  products: ProductDTO[];
  bundles: BundleDTO[];
  onReload: () => Promise<void>;
}) {
  const { showToast } = useToast();

  // Product modal (now records Harga Awal & Harga Reseller!)
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<ProductDTO | null>(null);
  const [pName, setPName] = useState("");
  const [pDesc, setPDesc] = useState("");
  const [pCost, setPCost] = useState("0");
  const [pReseller, setPReseller] = useState("0");
  const [pAttrs, setPAttrs] = useState("");

  // Variant modal
  const [varTargetProd, setVarTargetProd] = useState<ProductDTO | null>(null);
  const [vName, setVName] = useState("");
  const [vSku, setVSku] = useState("");
  const [vCostAdj, setVCostAdj] = useState("0");
  const [vAdj, setVAdj] = useState("0");
  const [vStock, setVStock] = useState("");

  // Bundle modal (now records Harga Awal & Harga Reseller!)
  const [bundleModalOpen, setBundleModalOpen] = useState(false);
  const [bName, setBName] = useState("");
  const [bDesc, setBDesc] = useState("");
  const [bCost, setBCost] = useState("0");
  const [bPrice, setBPrice] = useState("0");
  const [bItems, setBItems] = useState<BundleItemDTO[]>([]);

  const [confirmDel, setConfirmDel] = useState<{ type: "product" | "variant" | "bundle"; id: string; label: string } | null>(null);

  const openAddProduct = () => {
    setEditingProd(null);
    setPName("");
    setPDesc("");
    setPCost("0");
    setPReseller("0");
    setPAttrs("");
    setProdModalOpen(true);
  };

  const openEditProduct = (p: ProductDTO) => {
    setEditingProd(p);
    setPName(p.name);
    setPDesc(p.description);
    setPCost(String(p.costPrice ?? 0));
    setPReseller(String(p.resellerPrice ?? p.basePrice ?? 0));
    setPAttrs(p.attributes.map((a) => `${a.key}: ${a.value}`).join(", "));
    setProdModalOpen(true);
  };

  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const attrs = pAttrs
      .split(",")
      .map((pair) => {
        const [k, ...rest] = pair.split(":");
        return { key: (k ?? "").trim(), value: rest.join(":").trim() };
      })
      .filter((a) => a.key);

    const payload = {
      name: pName.trim(),
      description: pDesc.trim(),
      costPrice: Number(pCost || 0),
      resellerPrice: Number(pReseller || 0),
      attributes: attrs,
    };

    try {
      if (editingProd) {
        await apiFetch(`/api/products/${editingProd.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        showToast("Produk & harga berhasil diperbarui.");
      } else {
        await apiFetch(`/api/subprojects/${subprojectId}/products`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast("Produk baru berhasil ditambahkan.");
      }
      setProdModalOpen(false);
      await onReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menyimpan produk.", "error");
    }
  };

  const saveVariant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!varTargetProd) return;
    try {
      await apiFetch(`/api/products/${varTargetProd.id}/variants`, {
        method: "POST",
        body: JSON.stringify({
          name: vName.trim(),
          sku: vSku.trim(),
          costAdjustment: Number(vCostAdj || 0),
          priceAdjustment: Number(vAdj || 0),
          stock: vStock.trim() ? Number(vStock) : null,
        }),
      });
      setVarTargetProd(null);
      setVName("");
      setVSku("");
      setVCostAdj("0");
      setVAdj("0");
      setVStock("");
      showToast("Varian berhasil ditambahkan.");
      await onReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menambah varian.", "error");
    }
  };

  const openBundleModal = () => {
    setBName("");
    setBDesc("");
    if (products.length > 0) {
      const p0 = products[0];
      setBItems([{ productId: p0.id, productName: p0.name, variantId: null, variantName: "Bebas Pilih", qty: 3 }]);
      setBCost(String(p0.costPrice * 3));
      setBPrice(String(p0.resellerPrice * 3));
    } else {
      setBItems([]);
      setBCost("0");
      setBPrice("0");
    }
    setBundleModalOpen(true);
  };

  const recalcSuggestedBundleCost = (items: BundleItemDTO[]) => {
    let costSum = 0;
    let priceSum = 0;
    for (const it of items) {
      const p = products.find((x) => x.id === it.productId);
      if (!p) continue;
      const v = it.variantId ? p.variants.find((vr) => vr.id === it.variantId) : undefined;
      costSum += (p.costPrice + (v?.costAdjustment ?? 0)) * it.qty;
      priceSum += (p.resellerPrice + (v?.priceAdjustment ?? 0)) * it.qty;
    }
    setBCost(String(costSum));
    setBPrice(String(priceSum));
  };

  const saveBundle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bItems.length === 0) {
      showToast("Tambahkan minimal 1 item komposisi bundle.", "error");
      return;
    }
    try {
      await apiFetch(`/api/subprojects/${subprojectId}/bundles`, {
        method: "POST",
        body: JSON.stringify({
          name: bName.trim(),
          description: bDesc.trim(),
          costPrice: Number(bCost || 0),
          price: Number(bPrice || 0),
          items: bItems,
        }),
      });
      setBundleModalOpen(false);
      showToast("Bundle berhasil ditambahkan.");
      await onReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menyimpan bundle.", "error");
    }
  };

  const executeDelete = async () => {
    if (!confirmDel) return;
    try {
      const path =
        confirmDel.type === "product"
          ? `/api/products/${confirmDel.id}`
          : confirmDel.type === "variant"
          ? `/api/variants/${confirmDel.id}`
          : `/api/bundles/${confirmDel.id}`;
      await apiFetch(path, { method: "DELETE" });
      showToast(`"${confirmDel.label}" berhasil dihapus.`);
      await onReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menghapus item.", "error");
    }
  };

  const pProfit = Number(pReseller || 0) - Number(pCost || 0);
  const bProfit = Number(bPrice || 0) - Number(bCost || 0);

  return (
    <div className="space-y-6">
      {/* Products Section */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-purple" />
            <h2 className="text-base font-bold text-ink">Produk &amp; Varian</h2>
            <Badge tone="purple">{products.length}</Badge>
          </div>
          {canManage && (
            <Button variant="primary" size="sm" onClick={openAddProduct}>
              <Plus className="h-4 w-4" />
              Tambah Produk
            </Button>
          )}
        </div>

        {products.length === 0 ? (
          <Card className="py-10 text-center text-sm text-ink-secondary">
            Belum ada produk pada subproject ini. Tambahkan produk beserta Harga Awal &amp; Harga Reseller.
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {products.map((prod) => {
              const unitProfit = (prod.resellerPrice ?? prod.basePrice) - (prod.costPrice ?? 0);
              return (
                <Card key={prod.id} className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-ink">{prod.name}</h3>
                      <p className="text-xs text-ink-secondary">{prod.description || "Tanpa deskripsi."}</p>
                    </div>
                    {canManage && (
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => openEditProduct(prod)}
                          aria-label={`Edit ${prod.name}`}
                          className="rounded-lg border border-mint-border p-1.5 text-ink-body hover:border-purple hover:text-purple"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDel({ type: "product", id: prod.id, label: prod.name })}
                          aria-label={`Hapus ${prod.name}`}
                          className="rounded-lg border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Pricing Strip: Harga Awal / Harga Reseller / Keuntungan */}
                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-mint-border bg-mint-soft p-2.5 text-xs">
                    <div>
                      <p className="text-[10.5px] font-semibold text-ink-muted">Harga Awal</p>
                      <p className="font-bold text-ink">{formatCurrency(prod.costPrice)}</p>
                    </div>
                    <div>
                      <p className="text-[10.5px] font-semibold text-ink-muted">Harga Reseller</p>
                      <p className="font-bold text-purple">{formatCurrency(prod.resellerPrice ?? prod.basePrice)}</p>
                    </div>
                    <div>
                      <p className="text-[10.5px] font-semibold text-ink-muted">Untung / pcs</p>
                      <p className={`font-extrabold ${unitProfit >= 0 ? "text-green-700" : "text-red-700"}`}>
                        {unitProfit >= 0 ? "+" : ""}
                        {formatCurrency(unitProfit)}
                      </p>
                    </div>
                  </div>

                  {prod.attributes.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {prod.attributes.map((a, i) => (
                        <Badge key={i} tone="mint">
                          {a.key}: {a.value}
                        </Badge>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2 border-t border-mint-border pt-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-ink-secondary">
                        Varian ({prod.variants.length})
                      </span>
                      {canManage && (
                        <Button variant="outlinePurple" size="sm" onClick={() => setVarTargetProd(prod)}>
                          <Plus className="h-3 w-3" />
                          Tambah Varian
                        </Button>
                      )}
                    </div>

                    {prod.variants.length === 0 ? (
                      <p className="text-xs text-ink-muted">Belum ada varian khusus.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {prod.variants.map((v) => (
                          <div
                            key={v.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-mint-border bg-mint-soft px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-ink">{v.name}</span>
                              {v.sku && <span className="ml-1.5 text-ink-muted">({v.sku})</span>}
                              {v.costAdjustment !== 0 && (
                                <span className="ml-2 text-ink-secondary">
                                  Awal {v.costAdjustment > 0 ? "+" : ""}
                                  {formatCurrency(v.costAdjustment)}
                                </span>
                              )}
                              <span className="ml-2 font-semibold text-purple">
                                {v.priceAdjustment !== 0
                                  ? `Reseller ${v.priceAdjustment > 0 ? "+" : ""}${formatCurrency(v.priceAdjustment)}`
                                  : "Harga dasar"}
                              </span>
                              {v.stock !== null && (
                                <span className="ml-2 text-ink-secondary">Stok: {v.stock}</span>
                              )}
                            </div>
                            {canManage && (
                              <button
                                type="button"
                                onClick={() => setConfirmDel({ type: "variant", id: v.id, label: v.name })}
                                className="text-red-700 hover:underline"
                              >
                                Hapus
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Bundles Section */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-purple" />
            <h2 className="text-base font-bold text-ink">Bundle / Paket</h2>
            <Badge tone="mango">{bundles.length}</Badge>
          </div>
          {canManage && (
            <Button variant="secondary" size="sm" disabled={products.length === 0} onClick={openBundleModal}>
              <Plus className="h-4 w-4" />
              Tambah Bundle
            </Button>
          )}
        </div>

        {bundles.length === 0 ? (
          <Card className="py-8 text-center text-sm text-ink-secondary">
            Belum ada paket bundle pada subproject ini.
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
            {bundles.map((b) => {
              const bMargin = b.price - (b.costPrice ?? 0);
              return (
                <Card key={b.id} className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-ink">{b.name}</h3>
                      <p className="text-xs text-ink-secondary">{b.description || "Tanpa deskripsi."}</p>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => setConfirmDel({ type: "bundle", id: b.id, label: b.name })}
                        className="rounded-lg border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                        aria-label={`Hapus ${b.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-mint-border bg-mint-soft p-2.5 text-[11px]">
                    <div>
                      <p className="text-ink-muted">Awal</p>
                      <p className="font-bold text-ink">{formatCurrency(b.costPrice)}</p>
                    </div>
                    <div>
                      <p className="text-ink-muted">Reseller</p>
                      <p className="font-bold text-purple">{formatCurrency(b.price)}</p>
                    </div>
                    <div>
                      <p className="text-ink-muted">Untung</p>
                      <p className={`font-extrabold ${bMargin >= 0 ? "text-green-700" : "text-red-700"}`}>
                        +{formatCurrency(bMargin)}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1 border-t border-mint-border pt-2 text-xs text-ink-body">
                    <p className="font-semibold text-ink-secondary">Komposisi:</p>
                    {b.items.map((it, idx) => (
                      <p key={idx}>
                        • {it.qty}× {it.productName} {it.variantName ? `(${it.variantName})` : ""}
                      </p>
                    ))}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Product Modal */}
      <Modal
        open={prodModalOpen}
        title={editingProd ? "Ubah Produk" : "Tambah Produk"}
        onClose={() => setProdModalOpen(false)}
        footer={
          <>
            <Button variant="outline" onClick={() => setProdModalOpen(false)}>Batal</Button>
            <Button variant="primary" onClick={saveProduct}>Simpan Produk</Button>
          </>
        }
      >
        <form onSubmit={saveProduct} className="space-y-3.5">
          <div className="space-y-1.5">
            <label className="text-[13px] font-semibold text-ink">Nama Produk *</label>
            <Input value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Mis: Donuts" />
          </div>
          <div className="space-y-1.5">
            <label className="text-[13px] font-semibold text-ink">Deskripsi</label>
            <Input value={pDesc} onChange={(e) => setPDesc(e.target.value)} placeholder="Keterangan produk..." />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-ink">Harga Awal / Modal (Rp) *</label>
              <Input type="number" min={0} value={pCost} onChange={(e) => setPCost(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-ink">Harga Reseller / Jual (Rp) *</label>
              <Input type="number" min={0} value={pReseller} onChange={(e) => setPReseller(e.target.value)} />
            </div>
          </div>
          <div className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${pProfit >= 0 ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>
            Estimasi Keuntungan per unit: {pProfit >= 0 ? "+" : ""}
            {formatCurrency(pProfit)}
          </div>
          <div className="space-y-1.5">
            <label className="text-[13px] font-semibold text-ink">Atribut Tambahan (opsional)</label>
            <Input value={pAttrs} onChange={(e) => setPAttrs(e.target.value)} placeholder="Berat: 65g, Halal: Ya" />
          </div>
        </form>
      </Modal>

      {/* Variant Modal */}
      <Modal
        open={Boolean(varTargetProd)}
        title={`Tambah Varian — ${varTargetProd?.name ?? ""}`}
        onClose={() => setVarTargetProd(null)}
        footer={
          <>
            <Button variant="outline" onClick={() => setVarTargetProd(null)}>Batal</Button>
            <Button variant="primary" onClick={saveVariant}>Simpan Varian</Button>
          </>
        }
      >
        <form onSubmit={saveVariant} className="space-y-3.5">
          <div className="space-y-1.5">
            <label className="text-[13px] font-semibold text-ink">Nama Varian *</label>
            <Input value={vName} onChange={(e) => setVName(e.target.value)} placeholder="Mis: Matcha / Cokelat" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-ink">SKU (opsional)</label>
              <Input value={vSku} onChange={(e) => setVSku(e.target.value)} placeholder="DN-MTC" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-ink">Stok (opsional)</label>
              <Input type="number" value={vStock} onChange={(e) => setVStock(e.target.value)} placeholder="30" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-ink">Tambahan Harga Awal (Rp)</label>
              <Input type="number" value={vCostAdj} onChange={(e) => setVCostAdj(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-ink">Tambahan Harga Reseller (Rp)</label>
              <Input type="number" value={vAdj} onChange={(e) => setVAdj(e.target.value)} />
            </div>
          </div>
        </form>
      </Modal>

      {/* Bundle Modal */}
      <Modal
        open={bundleModalOpen}
        title="Tambah Bundle / Paket"
        wide
        onClose={() => setBundleModalOpen(false)}
        footer={
          <>
            <Button variant="outline" onClick={() => setBundleModalOpen(false)}>Batal</Button>
            <Button variant="primary" onClick={saveBundle}>Simpan Bundle</Button>
          </>
        }
      >
        <form onSubmit={saveBundle} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[13px] font-semibold text-ink">Nama Bundle *</label>
            <Input value={bName} onChange={(e) => setBName(e.target.value)} placeholder="Mis: Paket 6 Donuts" />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-ink">Harga Awal / Modal Paket (Rp) *</label>
              <Input type="number" min={0} value={bCost} onChange={(e) => setBCost(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-ink">Harga Reseller / Jual Paket (Rp) *</label>
              <Input type="number" min={0} value={bPrice} onChange={(e) => setBPrice(e.target.value)} />
            </div>
          </div>
          <div className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${bProfit >= 0 ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>
            Estimasi Keuntungan per paket: {bProfit >= 0 ? "+" : ""}
            {formatCurrency(bProfit)}
          </div>
          <div className="space-y-1.5">
            <label className="text-[13px] font-semibold text-ink">Deskripsi</label>
            <Input value={bDesc} onChange={(e) => setBDesc(e.target.value)} placeholder="Keterangan paket..." />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-ink">Komposisi Bundle</span>
              <Button
                type="button"
                variant="outlinePurple"
                size="sm"
                onClick={() => {
                  const first = products[0];
                  if (!first) return;
                  const next = [...bItems, { productId: first.id, productName: first.name, variantId: null, variantName: "Bebas Pilih", qty: 1 }];
                  setBItems(next);
                  recalcSuggestedBundleCost(next);
                }}
              >
                <Plus className="h-3 w-3" />
                Tambah Item
              </Button>
            </div>

            {bItems.map((it, idx) => {
              const pObj = products.find((p) => p.id === it.productId);
              return (
                <div key={idx} className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_76px_auto] items-center gap-2 rounded-xl border border-mint-border bg-mint-soft p-2.5">
                  <Select
                    value={it.productId}
                    onChange={(e) => {
                      const prod = products.find((p) => p.id === e.target.value);
                      if (!prod) return;
                      const next = bItems.map((x, i) => (i === idx ? { ...x, productId: prod.id, productName: prod.name, variantId: null, variantName: "Bebas Pilih" } : x));
                      setBItems(next);
                      recalcSuggestedBundleCost(next);
                    }}
                    className="min-h-[36px] text-xs"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </Select>
                  <Select
                    value={it.variantId ?? ""}
                    onChange={(e) => {
                      const v = pObj?.variants.find((vr) => vr.id === e.target.value);
                      const next = bItems.map((x, i) => (i === idx ? { ...x, variantId: v?.id ?? null, variantName: v?.name ?? "Bebas Pilih" } : x));
                      setBItems(next);
                      recalcSuggestedBundleCost(next);
                    }}
                    className="min-h-[36px] text-xs"
                  >
                    <option value="">Bebas Pilih</option>
                    {(pObj?.variants ?? []).map((v) => (
                      <option key={v.id} value={v.id}>{v.name}</option>
                    ))}
                  </Select>
                  <Input
                    type="number"
                    min={1}
                    value={it.qty}
                    onChange={(e) => {
                      const next = bItems.map((x, i) => (i === idx ? { ...x, qty: Math.max(1, Number(e.target.value || 1)) } : x));
                      setBItems(next);
                      recalcSuggestedBundleCost(next);
                    }}
                    className="min-h-[36px] text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = bItems.filter((_, i) => i !== idx);
                      setBItems(next);
                      recalcSuggestedBundleCost(next);
                    }}
                    className="rounded-md p-1.5 text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDel)}
        title={`Hapus ${confirmDel?.type === "product" ? "Produk" : confirmDel?.type === "variant" ? "Varian" : "Bundle"}?`}
        message={`"${confirmDel?.label}" akan dihapus secara permanen dari subproject ini.`}
        onClose={() => setConfirmDel(null)}
        onConfirm={executeDelete}
      />
    </div>
  );
}
