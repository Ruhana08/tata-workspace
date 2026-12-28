"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Search,
  Download,
  Columns3,
  ArrowUpDown,
  ChevronDown,
  RotateCcw,
  Trash2,
  Pencil,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Smartphone,
  AlertTriangle,
  Table2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { apiFetch, formatCellDisplay, formatCurrency, formatRelativeTime } from "@/lib/format";
import {
  ALL_COLUMN_TYPES,
  COLUMN_TYPE_LABELS,
  type ColumnType,
  type CustomTableDTO,
  type TableColumnDTO,
  type TableRecordDTO,
} from "@/lib/types";
import { useToast } from "./Toast";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Input,
  Modal,
  Select,
  statusBadgeTone,
} from "./ui";

interface RecordsResponse {
  columns: TableColumnDTO[];
  records: TableRecordDTO[];
  pagination: {
    page: number;
    pageSize: number;
    totalFiltered: number;
    totalPages: number;
  };
  summary: {
    totalRecords: number;
    totalCurrency: number | null;
    currencyLabel: string | null;
    totalQuantity: number | null;
    quantityLabel: string | null;
    statusBreakdown: { label: string; count: number }[];
  };
}

export function SubprojectTableTab({
  subprojectId,
  tables,
  activeTableId,
  onSelectTable,
  canEdit,
  canManage,
  onTablesChanged,
}: {
  subprojectId: string;
  tables: CustomTableDTO[];
  activeTableId: string;
  onSelectTable: (tableId: string) => void;
  canEdit: boolean;
  canManage: boolean;
  onTablesChanged: (selectTableId?: string) => Promise<void>;
}) {
  const { showToast } = useToast();

  const [tableData, setTableData] = useState<RecordsResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const [query, setQuery] = useState("");
  const [filterVal, setFilterVal] = useState("ALL");
  const [sortKey, setSortKey] = useState("");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Create / Rename / Delete Table
  const [createTblOpen, setCreateTblOpen] = useState(false);
  const [newTblName, setNewTblName] = useState("");
  const [newTblDesc, setNewTblDesc] = useState("");
  const [renameTblOpen, setRenameTblOpen] = useState(false);
  const [renameTblVal, setRenameTblVal] = useState("");
  const [deleteTblOpen, setDeleteTblOpen] = useState(false);

  // Record Add/Edit/Delete/Conflict
  const [recModal, setRecModal] = useState<{ mode: "add" | "edit"; record?: TableRecordDTO } | null>(null);
  const [recDraft, setRecDraft] = useState<Record<string, string | boolean | string[]>>({});
  const [recErrors, setRecErrors] = useState<Record<string, string>>({});
  const [deletingRec, setDeletingRec] = useState<TableRecordDTO | null>(null);
  const [conflict, setConflict] = useState<{ msg: string; rec: TableRecordDTO; pending: Record<string, unknown> } | null>(null);

  // Column Manager Drawer
  const [colDrawerOpen, setColDrawerOpen] = useState(false);
  const [newColLabel, setNewColLabel] = useState("");
  const [newColType, setNewColType] = useState<ColumnType>("text");
  const [newColOpts, setNewColOpts] = useState("");
  const [newColReq, setNewColReq] = useState(false);
  const [deletingCol, setDeletingCol] = useState<TableColumnDTO | null>(null);

  const activeTable = tables.find((t) => t.id === activeTableId) ?? tables[0] ?? null;

  const loadRecords = useCallback(async () => {
    if (!activeTable) {
      setTableData(null);
      return;
    }
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (query.trim()) sp.set("q", query.trim());
      const filterCol = activeTable.columns.find((c) => c.dataType === "select" && c.options.length > 0);
      if (filterCol && filterVal !== "ALL") {
        sp.set("filterKey", filterCol.colKey);
        sp.set("filterVal", filterVal);
      }
      if (sortKey) {
        sp.set("sortKey", sortKey);
        sp.set("sortDir", sortDir);
      }
      sp.set("page", String(page));
      sp.set("pageSize", "20");

      const res = await apiFetch<RecordsResponse>(`/api/tables/${activeTable.id}/records?${sp.toString()}`);
      setTableData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal memuat data tabel.", "error");
    } finally {
      setLoading(false);
    }
  }, [activeTable, query, filterVal, sortKey, sortDir, page, showToast]);

  useEffect(() => {
    const t = setTimeout(() => void loadRecords(), 120);
    return () => clearTimeout(t);
  }, [loadRecords]);

  useEffect(() => {
    setPage(1);
    setFilterVal("ALL");
    setSortKey("");
    setQuery("");
  }, [activeTableId]);

  const columns = tableData?.columns ?? activeTable?.columns ?? [];
  const visibleCols = useMemo(() => columns.filter((c) => !c.isHidden), [columns]);
  const filterCol = useMemo(
    () => columns.find((c) => c.dataType === "select" && c.options.length > 0),
    [columns]
  );

  const primaryTitleCol = columns.find((c) => c.isMobilePrimary && c.dataType === "text") ?? columns[0];
  const primaryStatusCol = columns.find((c) => c.isMobilePrimary && c.dataType === "select") ?? filterCol;
  const mobileSubCols = columns.filter(
    (c) => c.isMobilePrimary && c.colKey !== primaryTitleCol?.colKey && c.colKey !== primaryStatusCol?.colKey
  );

  const openAddRecord = () => {
    const next: Record<string, string | boolean | string[]> = {};
    columns.forEach((c) => {
      if (c.dataType === "checkbox") next[c.colKey] = false;
      else if (c.dataType === "multiselect") next[c.colKey] = [];
      else if (c.dataType === "select") next[c.colKey] = c.options[0] ?? "";
      else next[c.colKey] = "";
    });
    setRecDraft(next);
    setRecErrors({});
    setRecModal({ mode: "add" });
  };

  const openEditRecord = (rec: TableRecordDTO) => {
    const next: Record<string, string | boolean | string[]> = {};
    columns.forEach((c) => {
      const v = rec.data[c.colKey];
      if (c.dataType === "checkbox") next[c.colKey] = Boolean(v);
      else if (c.dataType === "multiselect") next[c.colKey] = Array.isArray(v) ? [...v] : [];
      else next[c.colKey] = v === undefined || v === null ? "" : String(v);
    });
    setRecDraft(next);
    setRecErrors({});
    setRecModal({ mode: "edit", record: rec });
  };

  const saveRecord = async (e: React.FormEvent, forceOverwrite = false) => {
    e.preventDefault();
    if (!activeTable || !recModal) return;
    setRecErrors({});
    try {
      if (recModal.mode === "add") {
        await apiFetch(`/api/tables/${activeTable.id}/records`, {
          method: "POST",
          body: JSON.stringify({ data: recDraft }),
        });
        showToast("Data pesanan berhasil ditambahkan.");
      } else if (recModal.record) {
        await apiFetch(`/api/tables/${activeTable.id}/records/${recModal.record.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            data: recDraft,
            expectedVersion: forceOverwrite ? undefined : recModal.record.version,
          }),
        });
        showToast("Perubahan berhasil disimpan.");
      }
      setRecModal(null);
      setConflict(null);
      await loadRecords();
      await onTablesChanged(activeTable.id);
    } catch (err) {
      const error = err as Error & { status?: number; fieldErrors?: Record<string, string>; conflict?: unknown };
      if (error.status === 409 && recModal.record) {
        setConflict({ msg: error.message, rec: recModal.record, pending: recDraft });
        return;
      }
      if (error.fieldErrors) {
        setRecErrors(error.fieldErrors);
      } else {
        showToast(error.message, "error");
      }
    }
  };

  const handleDeleteRecord = async () => {
    if (!activeTable || !deletingRec) return;
    try {
      await apiFetch(`/api/tables/${activeTable.id}/records/${deletingRec.id}`, { method: "DELETE" });
      showToast("Data berhasil dihapus.");
      await loadRecords();
      await onTablesChanged(activeTable.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menghapus data.", "error");
    }
  };

  const handleCreateTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTblName.trim()) return;
    try {
      const res = await apiFetch<{ id: string }>(`/api/subprojects/${subprojectId}/tables`, {
        method: "POST",
        body: JSON.stringify({
          name: newTblName.trim(),
          description: newTblDesc.trim(),
          columns: [
            { label: "Nama Pembeli", dataType: "text", isRequired: true, isMobilePrimary: true },
            { label: "No. Telepon", dataType: "phone", isRequired: false, isMobilePrimary: false },
            { label: "Jumlah", dataType: "number", isRequired: true, isMobilePrimary: true },
            { label: "Total (Rp)", dataType: "currency", isRequired: true, isMobilePrimary: true },
            { label: "Status Bayar", dataType: "select", isRequired: true, options: ["Lunas", "Belum Bayar"], isMobilePrimary: true },
          ],
        }),
      });
      setCreateTblOpen(false);
      setNewTblName("");
      setNewTblDesc("");
      showToast("Tabel baru berhasil dibuat.");
      await onTablesChanged(res.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal membuat tabel.", "error");
    }
  };

  const handleRenameTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTable || !renameTblVal.trim()) return;
    try {
      await apiFetch(`/api/tables/${activeTable.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: renameTblVal.trim() }),
      });
      setRenameTblOpen(false);
      showToast("Nama tabel berhasil diubah.");
      await onTablesChanged(activeTable.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal mengubah nama tabel.", "error");
    }
  };

  const handleDeleteTable = async () => {
    if (!activeTable) return;
    try {
      await apiFetch(`/api/tables/${activeTable.id}`, { method: "DELETE" });
      showToast(`Tabel "${activeTable.name}" dihapus.`);
      await onTablesChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menghapus tabel.", "error");
    }
  };

  const handleAddColumn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTable || !newColLabel.trim()) return;
    const opts = newColOpts
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await apiFetch(`/api/tables/${activeTable.id}/columns`, {
        method: "POST",
        body: JSON.stringify({
          label: newColLabel.trim(),
          dataType: newColType,
          isRequired: newColReq,
          options: opts,
        }),
      });
      setNewColLabel("");
      setNewColOpts("");
      setNewColReq(false);
      showToast("Kolom baru berhasil ditambahkan.");
      await loadRecords();
      await onTablesChanged(activeTable.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menambah kolom.", "error");
    }
  };

  const handlePatchColumn = async (colId: string, patch: Record<string, unknown>) => {
    if (!activeTable) return;
    try {
      await apiFetch(`/api/tables/${activeTable.id}/columns/${colId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      await loadRecords();
      await onTablesChanged(activeTable.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal mengubah kolom.", "error");
    }
  };

  const handleReorderCol = async (idx: number, dir: -1 | 1) => {
    if (!activeTable) return;
    const target = idx + dir;
    if (target < 0 || target >= columns.length) return;
    const ids = columns.map((c) => c.id);
    const [moved] = ids.splice(idx, 1);
    ids.splice(target, 0, moved);
    try {
      await apiFetch(`/api/tables/${activeTable.id}/columns/reorder`, {
        method: "POST",
        body: JSON.stringify({ orderedIds: ids }),
      });
      await loadRecords();
      await onTablesChanged(activeTable.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal mengurutkan kolom.", "error");
    }
  };

  const handleDeleteColumn = async () => {
    if (!activeTable || !deletingCol) return;
    try {
      await apiFetch(`/api/tables/${activeTable.id}/columns/${deletingCol.id}`, { method: "DELETE" });
      showToast(`Kolom "${deletingCol.label}" dihapus.`);
      await loadRecords();
      await onTablesChanged(activeTable.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal menghapus kolom.", "error");
    }
  };

  const buildExportUrl = (format: "xlsx" | "csv") => {
    if (!activeTable) return "#";
    const sp = new URLSearchParams({ format });
    if (query.trim()) sp.set("q", query.trim());
    if (filterCol && filterVal !== "ALL") {
      sp.set("filterKey", filterCol.colKey);
      sp.set("filterVal", filterVal);
    }
    return `/api/tables/${activeTable.id}/export?${sp.toString()}`;
  };

  const toggleSort = (colKey: string) => {
    if (sortKey === colKey) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(colKey);
      setSortDir("asc");
    }
  };

  return (
    <div className="space-y-4">
      {/* Table Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {tables.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectTable(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                t.id === activeTable?.id
                  ? "border-purple bg-purple text-white"
                  : "border-mint-border bg-white text-ink-body hover:border-purple"
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              {t.name}
              <span className="opacity-75">({t.recordCount})</span>
            </button>
          ))}
          {canManage && (
            <Button variant="outlinePurple" size="sm" onClick={() => setCreateTblOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Buat Tabel
            </Button>
          )}
        </div>

        {activeTable && canManage && (
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setRenameTblVal(activeTable.name);
                setRenameTblOpen(true);
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
              Ubah Nama
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-red-700 hover:bg-red-50"
              onClick={() => setDeleteTblOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus Tabel
            </Button>
          </div>
        )}
      </div>

      {!activeTable ? (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <Table2 className="h-10 w-10 text-purple/50" />
          <h3 className="text-base font-bold text-ink">Belum ada Custom Table</h3>
          <p className="max-w-sm text-sm text-ink-secondary">
            Buat tabel pertama untuk mulai mencatat pesanan atau data lain sesuai struktur yang Anda inginkan.
          </p>
          {canManage && (
            <Button variant="primary" onClick={() => setCreateTblOpen(true)}>
              <Plus className="h-4 w-4" />
              Buat Tabel Pertama
            </Button>
          )}
        </Card>
      ) : (
        <>
          {/* Dynamic Table Summary Strip */}
          {tableData && (
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <div className="rounded-2xl border border-mint-border bg-white p-3.5 shadow-xs">
                <p className="text-[11.5px] font-semibold text-ink-secondary">Jumlah Record</p>
                <p className="mt-0.5 text-xl font-extrabold text-ink">{tableData.summary.totalRecords}</p>
              </div>
              {tableData.summary.totalQuantity !== null && (
                <div className="rounded-2xl border border-mint-border bg-white p-3.5 shadow-xs">
                  <p className="text-[11.5px] font-semibold text-ink-secondary">{tableData.summary.quantityLabel}</p>
                  <p className="mt-0.5 text-xl font-extrabold text-ink">
                    {tableData.summary.totalQuantity.toLocaleString("id-ID")}
                  </p>
                </div>
              )}
              {tableData.summary.totalCurrency !== null && (
                <div className="rounded-2xl border border-mint-border bg-white p-3.5 shadow-xs">
                  <p className="text-[11.5px] font-semibold text-ink-secondary">{tableData.summary.currencyLabel}</p>
                  <p className="mt-0.5 text-lg font-extrabold text-purple">
                    {formatCurrency(tableData.summary.totalCurrency)}
                  </p>
                </div>
              )}
              {tableData.summary.statusBreakdown.length > 0 && (
                <div className="rounded-2xl border border-mango-border bg-mango-soft p-3.5">
                  <p className="text-[11.5px] font-semibold text-[#8A4B00]">Ringkasan Status</p>
                  <p className="mt-0.5 text-xs font-bold text-ink">
                    {tableData.summary.statusBreakdown.slice(0, 3).map((s) => `${s.count} ${s.label}`).join(" · ")}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] max-w-xs flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <Input
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setPage(1); }}
                  placeholder="Cari data..."
                  className="pl-9"
                />
              </div>

              {filterCol && (
                <Select
                  value={filterVal}
                  onChange={(e) => { setFilterVal(e.target.value); setPage(1); }}
                  className="hidden min-w-[165px] md:block"
                >
                  <option value="ALL">Semua {filterCol.label}</option>
                  {filterCol.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </Select>
              )}

              <Select
                value={sortKey ? `${sortKey}:${sortDir}` : ""}
                onChange={(e) => {
                  if (!e.target.value) setSortKey("");
                  else {
                    const [k, d] = e.target.value.split(":");
                    setSortKey(k);
                    setSortDir((d as "asc" | "desc") || "asc");
                  }
                }}
                className="min-w-[140px]"
              >
                <option value="">Urutkan...</option>
                {columns.map((c) => (
                  <React.Fragment key={c.id}>
                    <option value={`${c.colKey}:asc`}>{c.label} (A–Z / ↑)</option>
                    <option value={`${c.colKey}:desc`}>{c.label} (Z–A / ↓)</option>
                  </React.Fragment>
                ))}
              </Select>

              {(query || filterVal !== "ALL" || sortKey) && (
                <Button variant="ghost" size="sm" onClick={() => { setQuery(""); setFilterVal("ALL"); setSortKey(""); }}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </Button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canManage && (
                <Button variant="outlinePurple" size="sm" onClick={() => setColDrawerOpen(true)}>
                  <Columns3 className="h-3.5 w-3.5" />
                  Kolom
                </Button>
              )}
              <a href={buildExportUrl("xlsx")} download>
                <Button variant="outline" size="sm">
                  <Download className="h-3.5 w-3.5" />
                  XLSX
                </Button>
              </a>
              <a href={buildExportUrl("csv")} download>
                <Button variant="outline" size="sm">
                  <Download className="h-3.5 w-3.5" />
                  CSV
                </Button>
              </a>
              {canEdit && (
                <Button variant="primary" size="sm" onClick={openAddRecord}>
                  <Plus className="h-4 w-4" />
                  Tambah Data
                </Button>
              )}
            </div>
          </div>

          {/* Mobile filter chips */}
          {filterCol && (
            <div className="flex flex-wrap gap-2 md:hidden">
              <button
                type="button"
                onClick={() => setFilterVal("ALL")}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                  filterVal === "ALL" ? "border-purple bg-purple text-white" : "border-mint-border bg-white text-ink-body"
                }`}
              >
                Semua
              </button>
              {filterCol.options.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setFilterVal(opt)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                    filterVal === opt ? "border-mango bg-mango text-mango-ink" : "border-mint-border bg-white text-ink-body"
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          )}

          {/* Data Display */}
          {loading && !tableData ? (
            <div className="h-44 animate-pulse rounded-2xl border border-mint-border bg-white/70" />
          ) : !tableData || tableData.records.length === 0 ? (
            <Card className="flex flex-col items-center gap-2.5 py-12 text-center">
              <Search className="h-7 w-7 text-purple/50" />
              <p className="text-sm font-bold text-ink">
                {query || filterVal !== "ALL" ? "Data tidak ditemukan" : "Belum ada baris data"}
              </p>
              <p className="text-xs text-ink-secondary">
                {query || filterVal !== "ALL"
                  ? "Coba ubah kata kunci pencarian atau reset filter."
                  : "Klik Tambah Data atau gunakan tab Import Data untuk mengisi tabel ini."}
              </p>
            </Card>
          ) : (
            <>
              {/* Desktop Data Table */}
              <div className="hidden overflow-hidden rounded-2xl border border-mint-border bg-white shadow-xs md:block">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-mint-border bg-mint-soft">
                        {visibleCols.map((col) => (
                          <th
                            key={col.id}
                            onClick={() => toggleSort(col.colKey)}
                            className="cursor-pointer select-none whitespace-nowrap px-4 py-3 text-xs font-bold text-ink-secondary hover:text-purple"
                          >
                            <span className="inline-flex items-center gap-1">
                              {col.label}
                              <ArrowUpDown className="h-3 w-3 opacity-60" />
                            </span>
                          </th>
                        ))}
                        {canEdit && (
                          <th className="whitespace-nowrap px-4 py-3 text-right text-xs font-bold text-ink-secondary">
                            Aksi
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {tableData.records.map((rec) => (
                        <tr key={rec.id} className="border-b border-mint-border last:border-0 hover:bg-mint-soft/50">
                          {visibleCols.map((col) => {
                            const val = rec.data[col.colKey];
                            return (
                              <td key={col.id} className="px-4 py-3 align-middle whitespace-nowrap">
                                {col.dataType === "select" ? (
                                  <Badge tone={statusBadgeTone(String(val ?? ""))}>
                                    {String(val || "—")}
                                  </Badge>
                                ) : col.dataType === "multiselect" ? (
                                  <div className="flex flex-wrap gap-1">
                                    {Array.isArray(val) && val.length > 0 ? (
                                      val.map((tag) => (
                                        <Badge key={tag} tone="purple">
                                          {tag}
                                        </Badge>
                                      ))
                                    ) : (
                                      <span className="text-ink-muted">—</span>
                                    )}
                                  </div>
                                ) : col.dataType === "checkbox" ? (
                                  <Badge tone={val ? "success" : "neutral"}>{val ? "Ya" : "Tidak"}</Badge>
                                ) : (
                                  <span className={col.colKey === primaryTitleCol?.colKey ? "font-semibold text-ink" : "text-ink-body"}>
                                    {formatCellDisplay(col, val)}
                                  </span>
                                )}
                              </td>
                            );
                          })}
                          {canEdit && (
                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              <div className="inline-flex gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditRecord(rec)}
                                  className="rounded-lg px-2 py-1 text-xs font-semibold text-purple hover:bg-purple-soft"
                                >
                                  Ubah
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingRec(rec)}
                                  className="rounded-lg px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                                >
                                  Hapus
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Expandable Cards (375×812 — zero horizontal scroll!) */}
              <div className="flex flex-col gap-3 md:hidden">
                {tableData.records.map((rec) => {
                  const isOpen = Boolean(expandedIds[rec.id]);
                  const titleText = primaryTitleCol ? formatCellDisplay(primaryTitleCol, rec.data[primaryTitleCol.colKey]) : "Record";
                  const statusText = primaryStatusCol ? String(rec.data[primaryStatusCol.colKey] ?? "") : "";
                  const subText = mobileSubCols
                    .map((c) => formatCellDisplay(c, rec.data[c.colKey]))
                    .filter((s) => s !== "—")
                    .join(" · ");

                  return (
                    <article
                      key={rec.id}
                      className={`overflow-hidden rounded-2xl border bg-white shadow-xs ${
                        isOpen ? "border-purple" : "border-mint-border"
                      }`}
                    >
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setExpandedIds((prev) => ({ ...prev, [rec.id]: !prev[rec.id] }))}
                        className="flex w-full items-center justify-between gap-3 p-4 text-left"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-[14.5px] font-bold text-ink">{titleText}</span>
                            {statusText && <Badge tone={statusBadgeTone(statusText)}>{statusText}</Badge>}
                          </div>
                          {subText && <p className="truncate text-xs text-ink-secondary">{subText}</p>}
                        </div>
                        <ChevronDown className={`h-5 w-5 shrink-0 text-purple transition-transform ${isOpen ? "rotate-180" : ""}`} />
                      </button>

                      {isOpen && (
                        <div className="space-y-3 border-t border-mint-border px-4 pb-4 pt-3">
                          <dl className="space-y-2">
                            {columns.map((c) => (
                              <div key={c.id} className="flex items-start justify-between gap-3 text-[13px]">
                                <dt className="shrink-0 text-ink-secondary">{c.label}</dt>
                                <dd className="break-words text-right font-semibold text-ink">
                                  {formatCellDisplay(c, rec.data[c.colKey])}
                                </dd>
                              </div>
                            ))}
                            <div className="flex items-start justify-between gap-3 text-[11px] text-ink-muted">
                              <dt>Diperbarui</dt>
                              <dd>{formatRelativeTime(rec.updatedAt)} · {rec.updatedByName}</dd>
                            </div>
                          </dl>

                          {canEdit && (
                            <div className="flex gap-2 border-t border-mint-border pt-3">
                              <Button variant="outline" size="sm" className="flex-1" onClick={() => openEditRecord(rec)}>
                                <Pencil className="h-3.5 w-3.5" />
                                Ubah Data
                              </Button>
                              <Button variant="dangerOutline" size="sm" onClick={() => setDeletingRec(rec)}>
                                <Trash2 className="h-3.5 w-3.5" />
                                Hapus
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>

              {/* Pagination */}
              {tableData.pagination.totalPages > 1 && (
                <div className="flex items-center justify-between text-xs text-ink-secondary">
                  <span>
                    Menampilkan {tableData.records.length} dari {tableData.pagination.totalFiltered} baris (Halaman {tableData.pagination.page}/{tableData.pagination.totalPages})
                  </span>
                  <div className="flex gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Prev
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= tableData.pagination.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Create Table Modal */}
      <Modal
        open={createTblOpen}
        title="Buat Custom Table Baru"
        onClose={() => setCreateTblOpen(false)}
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateTblOpen(false)}>Batal</Button>
            <Button variant="primary" onClick={handleCreateTable}>Buat Tabel</Button>
          </>
        }
      >
        <form onSubmit={handleCreateTable} className="space-y-3.5">
          <div className="space-y-1.5">
            <label className="text-[13px] font-semibold text-ink">Nama Tabel *</label>
            <Input value={newTblName} onChange={(e) => setNewTblName(e.target.value)} placeholder="Mis: Rekap Pesanan Batch 3" />
          </div>
          <div className="space-y-1.5">
            <label className="text-[13px] font-semibold text-ink">Deskripsi</label>
            <Input value={newTblDesc} onChange={(e) => setNewTblDesc(e.target.value)} placeholder="Keterangan singkat..." />
          </div>
          <p className="text-xs text-ink-secondary">
            Setelah tabel dibuat, Anda bebas menambah, menghapus, mengubah tipe, atau mengurutkan kolom melalui tombol <strong>Kolom</strong>.
          </p>
        </form>
      </Modal>

      {/* Rename Table Modal */}
      <Modal
        open={renameTblOpen}
        title="Ubah Nama Tabel"
        onClose={() => setRenameTblOpen(false)}
        footer={
          <>
            <Button variant="outline" onClick={() => setRenameTblOpen(false)}>Batal</Button>
            <Button variant="primary" onClick={handleRenameTable}>Simpan</Button>
          </>
        }
      >
        <form onSubmit={handleRenameTable}>
          <Input value={renameTblVal} onChange={(e) => setRenameTblVal(e.target.value)} />
        </form>
      </Modal>

      {/* Dynamic Add / Edit Record Modal (supports ALL 9 column types!) */}
      <Modal
        open={Boolean(recModal)}
        title={recModal?.mode === "edit" ? "Ubah Data" : "Tambah Data"}
        onClose={() => setRecModal(null)}
        footer={
          <>
            <Button variant="outline" onClick={() => setRecModal(null)}>Batal</Button>
            <Button variant="primary" onClick={(e) => void saveRecord(e)}>Simpan</Button>
          </>
        }
      >
        <form onSubmit={(e) => void saveRecord(e)} className="space-y-3.5">
          {columns.map((col) => (
            <div key={col.id} className="space-y-1.5">
              <label className="block text-[13px] font-semibold text-ink">
                {col.label}
                {col.isRequired && <span className="ml-0.5 text-red-700">*</span>}
                <span className="ml-1.5 text-[11px] font-normal text-ink-muted">({COLUMN_TYPE_LABELS[col.dataType]})</span>
              </label>

              {col.dataType === "checkbox" ? (
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink-body">
                  <input
                    type="checkbox"
                    checked={Boolean(recDraft[col.colKey])}
                    onChange={(e) => setRecDraft((prev) => ({ ...prev, [col.colKey]: e.target.checked }))}
                    className="h-4 w-4 accent-purple"
                  />
                  Ya / Selesai
                </label>
              ) : col.dataType === "select" ? (
                <Select
                  value={String(recDraft[col.colKey] ?? "")}
                  hasError={Boolean(recErrors[col.colKey])}
                  onChange={(e) => setRecDraft((prev) => ({ ...prev, [col.colKey]: e.target.value }))}
                  className="w-full"
                >
                  {col.options.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </Select>
              ) : col.dataType === "multiselect" ? (
                <div className="flex flex-wrap gap-2">
                  {col.options.map((opt) => {
                    const selected = Array.isArray(recDraft[col.colKey]) && (recDraft[col.colKey] as string[]).includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          setRecDraft((prev) => {
                            const cur = Array.isArray(prev[col.colKey]) ? (prev[col.colKey] as string[]) : [];
                            return {
                              ...prev,
                              [col.colKey]: selected ? cur.filter((x) => x !== opt) : [...cur, opt],
                            };
                          })
                        }
                        className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                          selected ? "border-purple bg-purple text-white" : "border-mint-border bg-white text-ink-body"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <Input
                  type={col.dataType === "date" ? "date" : col.dataType === "email" ? "email" : col.dataType === "phone" ? "tel" : "text"}
                  inputMode={col.dataType === "number" || col.dataType === "currency" ? "decimal" : undefined}
                  value={String(recDraft[col.colKey] ?? "")}
                  hasError={Boolean(recErrors[col.colKey])}
                  onChange={(e) => setRecDraft((prev) => ({ ...prev, [col.colKey]: e.target.value }))}
                  placeholder={`Masukkan ${col.label.toLowerCase()}`}
                />
              )}
              {recErrors[col.colKey] && (
                <p className="text-xs font-medium text-red-700">{recErrors[col.colKey]}</p>
              )}
            </div>
          ))}
        </form>
      </Modal>

      {/* Optimistic Conflict Resolution Modal */}
      <Modal
        open={Boolean(conflict)}
        title="Konflik Perubahan Data"
        onClose={() => setConflict(null)}
        footer={
          <>
            <Button variant="outline" onClick={() => { setConflict(null); setRecModal(null); void loadRecords(); }}>
              Muat Versi Terbaru
            </Button>
            <Button variant="primary" onClick={(e) => void saveRecord(e, true)}>
              Tetap Simpan Perubahan Saya
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{conflict?.msg}</span>
        </div>
      </Modal>

      {/* Column Manager Drawer */}
      {colDrawerOpen && activeTable && (
        <div className="fixed inset-0 z-50 flex justify-end bg-ink/40" onClick={() => setColDrawerOpen(false)}>
          <div
            className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-mint-border px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-purple">Kelola Kolom — {activeTable.name}</h2>
                <p className="text-xs text-ink-secondary">Ubah nama, tipe, urutan, atau visibilitas kolom.</p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setColDrawerOpen(false)}>Tutup</Button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
              {columns.map((col, idx) => (
                <div key={col.id} className="space-y-2 rounded-xl border border-mint-border bg-mint-soft p-3">
                  <div className="flex items-center gap-2">
                    <Input
                      defaultValue={col.label}
                      onBlur={(e) => {
                        if (e.target.value.trim() && e.target.value.trim() !== col.label) {
                          void handlePatchColumn(col.id, { label: e.target.value.trim() });
                        }
                      }}
                      className="min-h-[34px] text-xs font-semibold"
                    />
                    <Select
                      value={col.dataType}
                      onChange={(e) => void handlePatchColumn(col.id, { dataType: e.target.value })}
                      className="min-h-[34px] w-[135px] shrink-0 text-xs"
                    >
                      {ALL_COLUMN_TYPES.map((t) => (
                        <option key={t} value={t}>{COLUMN_TYPE_LABELS[t]}</option>
                      ))}
                    </Select>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handlePatchColumn(col.id, { isHidden: !col.isHidden })}
                        className="inline-flex items-center gap-1 rounded-md border border-mint-border bg-white px-2 py-1 text-[11px] font-semibold"
                      >
                        {col.isHidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                        {col.isHidden ? "Tersembunyi" : "Tampil"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePatchColumn(col.id, { isMobilePrimary: !col.isMobilePrimary })}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold ${
                          col.isMobilePrimary ? "border-purple-border bg-purple-soft text-purple" : "border-mint-border bg-white text-ink-muted"
                        }`}
                      >
                        <Smartphone className="h-3 w-3" />
                        Mobile
                      </button>
                    </div>
                    <div className="flex gap-1">
                      <button type="button" disabled={idx === 0} onClick={() => void handleReorderCol(idx, -1)} className="rounded border border-mint-border bg-white p-1 disabled:opacity-30">
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button type="button" disabled={idx === columns.length - 1} onClick={() => void handleReorderCol(idx, 1)} className="rounded border border-mint-border bg-white p-1 disabled:opacity-30">
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button type="button" disabled={columns.length <= 1} onClick={() => setDeletingCol(col)} className="rounded border border-red-200 bg-white p-1 text-red-700 disabled:opacity-30">
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}

              <form onSubmit={handleAddColumn} className="space-y-2.5 rounded-xl border border-dashed border-purple-border bg-purple-soft/50 p-3.5">
                <p className="text-xs font-bold uppercase tracking-wide text-purple">Tambah Kolom Baru</p>
                <div className="grid grid-cols-2 gap-2">
                  <Input placeholder="Nama kolom" value={newColLabel} onChange={(e) => setNewColLabel(e.target.value)} className="min-h-[36px] text-xs" />
                  <Select value={newColType} onChange={(e) => setNewColType(e.target.value as ColumnType)} className="min-h-[36px] text-xs">
                    {ALL_COLUMN_TYPES.map((t) => (
                      <option key={t} value={t}>{COLUMN_TYPE_LABELS[t]}</option>
                    ))}
                  </Select>
                </div>
                {(newColType === "select" || newColType === "multiselect") && (
                  <Input placeholder="Opsi dipisah koma (mis: Cokelat, Matcha)" value={newColOpts} onChange={(e) => setNewColOpts(e.target.value)} className="min-h-[36px] text-xs" />
                )}
                <div className="flex items-center justify-between">
                  <label className="inline-flex items-center gap-1.5 text-xs">
                    <input type="checkbox" checked={newColReq} onChange={(e) => setNewColReq(e.target.checked)} className="accent-purple" />
                    Wajib diisi
                  </label>
                  <Button type="submit" variant="primary" size="sm">
                    <Plus className="h-3.5 w-3.5" />
                    Tambah
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingRec)}
        title="Hapus Data Pesanan?"
        message="Data akan dihapus permanen (tidak ada fitur Trash). Riwayat penghapusan tetap tercatat di Activity Log."
        confirmLabel="Ya, Hapus"
        onClose={() => setDeletingRec(null)}
        onConfirm={handleDeleteRecord}
      />

      <ConfirmDialog
        open={deleteTblOpen}
        title="Hapus Custom Table?"
        message={`Menghapus "${activeTable?.name}" akan menghapus seluruh kolom dan ${activeTable?.recordCount ?? 0} data di dalamnya secara permanen.`}
        confirmLabel="Ya, Hapus Tabel"
        onClose={() => setDeleteTblOpen(false)}
        onConfirm={handleDeleteTable}
      />

      <ConfirmDialog
        open={Boolean(deletingCol)}
        title="Hapus Kolom?"
        message={`Menghapus kolom "${deletingCol?.label}" akan menghilangkan kolom tersebut dari tampilan dan seluruh form input.`}
        confirmLabel="Ya, Hapus Kolom"
        onClose={() => setDeletingCol(null)}
        onConfirm={handleDeleteColumn}
      />
    </div>
  );
}
