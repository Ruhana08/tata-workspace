"use client";

import React, { useRef, useState } from "react";
import { Upload, FileSpreadsheet, Link2, CheckCircle2, AlertTriangle, Sparkles } from "lucide-react";
import { apiFetch } from "@/lib/format";
import { ALL_COLUMN_TYPES, COLUMN_TYPE_LABELS, type ColumnType, type CustomTableDTO } from "@/lib/types";
import { useToast } from "./Toast";
import { Badge, Button, Card, Input, Select } from "./ui";

interface DetectedCol {
  header: string;
  suggestedType: ColumnType;
  suggestedOptions: string[];
  matchedColKey: string | null;
  matchedLabel: string | null;
  isRecognized: boolean;
  isNoisy: boolean;
  sampleValue: string;
}

interface PreviewSheet {
  sheetName: string;
  rowCount: number;
  detectedColumns: DetectedCol[];
  rows: Record<string, string>[];
}

interface PreviewResponse {
  fileName: string;
  sheets: PreviewSheet[];
  targetColumns: { colKey: string; label: string; dataType: string; options: string[] }[];
}

interface MappingState {
  header: string;
  action: "map" | "create" | "skip";
  targetColKey: string;
  newLabel: string;
  newType: ColumnType;
  newOptions: string[];
  isRecognized: boolean;
  isNoisy: boolean;
  sampleValue: string;
}

export function SubprojectImportTab({
  tables,
  canEdit,
  onImported,
}: {
  tables: CustomTableDTO[];
  canEdit: boolean;
  onImported: (tableId: string) => Promise<void>;
}) {
  const { showToast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [targetTableId, setTargetTableId] = useState(tables[0]?.id ?? "");
  const [source, setSource] = useState<"file" | "gsheets">("file");
  const [gsheetUrl, setGsheetUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [configNotice, setConfigNotice] = useState(false);

  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [mappings, setMappings] = useState<MappingState[]>([]);
  const [dedupeKey, setDedupeKey] = useState("");
  const [result, setResult] = useState<{
    inserted: number;
    skippedDuplicates: number;
    createdColumnsCount: number;
    failedRows: { rowNumber: number; errors: Record<string, string> }[];
  } | null>(null);

  const hydrateMappings = (sheet: PreviewSheet) => {
    setMappings(
      sheet.detectedColumns.map((dc) => ({
        header: dc.header,
        action: dc.isRecognized ? "map" : dc.isNoisy ? "skip" : "create",
        targetColKey: dc.matchedColKey ?? "",
        newLabel: dc.header,
        newType: dc.suggestedType,
        newOptions: dc.suggestedOptions,
        isRecognized: dc.isRecognized,
        isNoisy: dc.isNoisy,
        sampleValue: dc.sampleValue,
      }))
    );
  };

  const handleFileUpload = async (file: File) => {
    if (!targetTableId) {
      setError("Buat tabel terlebih dahulu sebelum mengimpor data.");
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    setConfigNotice(false);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const data = await apiFetch<PreviewResponse>(`/api/tables/${targetTableId}/import/preview`, {
        method: "POST",
        body: fd,
      });
      setPreview(data);
      setSheetIdx(0);
      hydrateMappings(data.sheets[0]);
      showToast(`Preview "${data.fileName}" siap dikonfirmasi.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membaca file.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSheetsPreview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetTableId) {
      setError("Pilih tabel tujuan terlebih dahulu.");
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    setConfigNotice(false);
    try {
      const data = await apiFetch<PreviewResponse>("/api/import/google-sheets", {
        method: "POST",
        body: JSON.stringify({ tableId: targetTableId, sheetUrl: gsheetUrl.trim() }),
      });
      setPreview(data);
      setSheetIdx(0);
      hydrateMappings(data.sheets[0]);
      showToast("Data Google Sheets berhasil dibaca untuk preview.");
    } catch (err) {
      const e = err as Error & { requiresConfig?: boolean };
      setError(e.message);
      setConfigNotice(Boolean(e.requiresConfig));
    } finally {
      setLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!preview) return;
    const sheet = preview.sheets[sheetIdx];
    const activeMappings = mappings.filter((m) => m.action !== "skip");
    if (activeMappings.length === 0) {
      setError("Pilih minimal 1 kolom yang dipetakan atau dibuat baru.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        inserted: number;
        skippedDuplicates: number;
        createdColumnsCount: number;
        failedRows: { rowNumber: number; errors: Record<string, string> }[];
      }>(`/api/tables/${targetTableId}/import/commit`, {
        method: "POST",
        body: JSON.stringify({
          sourceLabel: `${preview.fileName} (${sheet.sheetName})`,
          mappings: mappings.map((m) => ({
            header: m.header,
            action: m.action,
            targetColKey: m.action === "map" ? m.targetColKey : null,
            newLabel: m.newLabel,
            newType: m.newType,
            newOptions: m.newOptions,
          })),
          rows: sheet.rows,
          dedupeKey: dedupeKey || null,
        }),
      });
      setResult(res);
      showToast(`${res.inserted} baris berhasil diimpor ke database.`);
      await onImported(targetTableId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan hasil impor.");
    } finally {
      setLoading(false);
    }
  };

  if (!canEdit) {
    return (
      <Card className="py-10 text-center text-sm text-ink-secondary">
        Role <strong>Viewer</strong> tidak memiliki izin untuk mengimpor data.
      </Card>
    );
  }

  if (tables.length === 0) {
    return (
      <Card className="py-10 text-center text-sm text-ink-secondary">
        Buat minimal satu Custom Table di tab <strong>Data Pesanan</strong> sebelum melakukan impor.
      </Card>
    );
  }

  const activeSheet = preview?.sheets[sheetIdx];

  return (
    <div className="space-y-5">
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink">Import Data (Satu Arah ke Database)</h2>
            <p className="text-xs text-ink-secondary">
              Data dari spreadsheet disalin ke database platform. Perubahan selanjutnya dilakukan di dalam platform.
            </p>
          </div>
          <div className="flex gap-1 rounded-xl border border-mint-border bg-mint-subtle p-1">
            <button
              type="button"
              onClick={() => { setSource("file"); setError(null); setConfigNotice(false); }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                source === "file" ? "bg-white text-purple shadow-xs" : "text-ink-body"
              }`}
            >
              Upload XLSX / CSV
            </button>
            <button
              type="button"
              onClick={() => { setSource("gsheets"); setError(null); }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                source === "gsheets" ? "bg-white text-purple shadow-xs" : "text-ink-body"
              }`}
            >
              Google Sheets
            </button>
          </div>
        </div>

        <div className="space-y-1.5 max-w-md">
          <label htmlFor="imp-target-tbl" className="text-xs font-bold text-ink">
            Tabel Tujuan
          </label>
          <Select
            id="imp-target-tbl"
            value={targetTableId}
            onChange={(e) => { setTargetTableId(e.target.value); setPreview(null); setResult(null); }}
            className="w-full"
          >
            {tables.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.recordCount} baris)
              </option>
            ))}
          </Select>
        </div>

        {source === "file" ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-dashed border-purple-border bg-mint-soft p-5">
            <div className="flex items-center gap-3.5">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-purple-soft text-purple">
                <FileSpreadsheet className="h-6 w-6" />
              </span>
              <div>
                <p className="text-sm font-bold text-ink">Pilih file .xlsx atau .csv</p>
                <p className="text-xs text-ink-secondary">
                  Maksimal 10 MB · Formula spreadsheet tidak dieksekusi demi keamanan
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
                if (f) void handleFileUpload(f);
              }}
            />
            <Button variant="primary" size="sm" disabled={loading} onClick={() => fileRef.current?.click()}>
              <Upload className="h-4 w-4" />
              {loading ? "Membaca..." : "Pilih File"}
            </Button>
          </div>
        ) : (
          <form onSubmit={handleGoogleSheetsPreview} className="space-y-3 rounded-2xl border border-mint-border bg-mint-soft p-4">
            <div className="space-y-1.5">
              <label htmlFor="gsheet-url" className="flex items-center gap-1.5 text-xs font-bold text-ink">
                <Link2 className="h-3.5 w-3.5 text-purple" />
                URL Google Sheets
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="gsheet-url"
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  value={gsheetUrl}
                  onChange={(e) => setGsheetUrl(e.target.value)}
                  className="flex-1"
                />
                <Button type="submit" variant="secondary" disabled={loading}>
                  {loading ? "Mengambil..." : "Baca Sheet"}
                </Button>
              </div>
            </div>
            <p className="text-[11.5px] text-ink-secondary">
              Untuk sheet privat, konfigurasi <code>GOOGLE_SHEETS_API_KEY</code> di file <code>.env.local</code>. Untuk sheet dengan akses publik (&ldquo;Siapa saja dengan link dapat melihat&rdquo;), sistem akan membacanya langsung.
            </p>
          </form>
        )}

        {error && (
          <div className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
            configNotice ? "border-amber-200 bg-amber-50 text-amber-900" : "border-red-200 bg-red-50 text-red-800"
          }`}>
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </Card>

      {/* Result Summary */}
      {result && (
        <Card className="border-purple-border bg-purple-soft/50 space-y-2.5">
          <div className="flex items-center gap-2 text-purple">
            <CheckCircle2 className="h-5 w-5" />
            <h3 className="text-base font-bold">Hasil Import</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone="success">{result.inserted} baris tersimpan</Badge>
            {result.createdColumnsCount > 0 && (
              <Badge tone="purple">{result.createdColumnsCount} kolom baru dibuat</Badge>
            )}
            {result.skippedDuplicates > 0 && (
              <Badge tone="warning">{result.skippedDuplicates} duplikat dilewati</Badge>
            )}
            {result.failedRows.length > 0 && (
              <Badge tone="danger">{result.failedRows.length} baris gagal validasi</Badge>
            )}
          </div>
          {result.failedRows.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs text-red-800">
              {result.failedRows.slice(0, 5).map((f) => (
                <li key={f.rowNumber}>
                  Baris #{f.rowNumber}: {Object.values(f.errors).join(" · ")}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {/* Interactive Preview & Mapping */}
      {preview && activeSheet && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-ink">
                Preview &amp; Pemetaan Kolom — {preview.fileName}
              </h3>
              <p className="text-xs text-ink-secondary">
                Tentukan apakah tiap kolom dipetakan ke kolom yang ada, dibuat sebagai kolom baru, atau dilewati.
              </p>
            </div>
            {preview.sheets.length > 1 && (
              <Select
                value={sheetIdx}
                onChange={(e) => {
                  const idx = Number(e.target.value);
                  setSheetIdx(idx);
                  hydrateMappings(preview.sheets[idx]);
                }}
                className="min-h-[36px] text-xs"
              >
                {preview.sheets.map((s, idx) => (
                  <option key={s.sheetName} value={idx}>
                    {s.sheetName} ({s.rowCount} baris)
                  </option>
                ))}
              </Select>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {mappings.map((m, idx) => (
              <div
                key={m.header}
                className={`rounded-xl border p-3.5 space-y-2.5 ${
                  m.action === "skip" ? "border-slate-200 bg-slate-50 opacity-70" : "border-mint-border bg-mint-soft"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-ink">{m.header}</p>
                    <p className="truncate text-[11px] text-ink-muted">
                      Contoh: {m.sampleValue || "—"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1 shrink-0">
                    {m.isRecognized ? (
                      <Badge tone="success">Dikenali</Badge>
                    ) : m.isNoisy ? (
                      <Badge tone="warning">
                        <Sparkles className="h-3 w-3" /> Otomatis
                      </Badge>
                    ) : (
                      <Badge tone="mango">Belum dikenali</Badge>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Select
                    value={m.action}
                    onChange={(e) =>
                      setMappings((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, action: e.target.value as MappingState["action"] } : x))
                      )
                    }
                    className="min-h-[36px] w-full text-xs font-semibold"
                  >
                    <option value="map">Petakan ke kolom ada</option>
                    <option value="create">Buat kolom baru</option>
                    <option value="skip">Lewati kolom ini</option>
                  </Select>

                  {m.action === "map" && (
                    <Select
                      value={m.targetColKey}
                      onChange={(e) =>
                        setMappings((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, targetColKey: e.target.value } : x))
                        )
                      }
                      className="min-h-[36px] w-full text-xs"
                    >
                      <option value="">Pilih kolom tujuan...</option>
                      {preview.targetColumns.map((tc) => (
                        <option key={tc.colKey} value={tc.colKey}>
                          {tc.label} ({tc.dataType})
                        </option>
                      ))}
                    </Select>
                  )}

                  {m.action === "create" && (
                    <Select
                      value={m.newType}
                      onChange={(e) =>
                        setMappings((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, newType: e.target.value as ColumnType } : x))
                        )
                      }
                      className="min-h-[36px] w-full text-xs"
                    >
                      {ALL_COLUMN_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {COLUMN_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </Select>
                  )}
                </div>

                {m.action === "create" && (
                  <Input
                    value={m.newLabel}
                    placeholder="Nama kolom baru"
                    onChange={(e) =>
                      setMappings((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, newLabel: e.target.value } : x))
                      )
                    }
                    className="min-h-[34px] text-xs"
                  />
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-mint-border pt-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
              <span>Cegah duplikat berdasarkan:</span>
              <Select
                value={dedupeKey}
                onChange={(e) => setDedupeKey(e.target.value)}
                className="min-h-[34px] min-w-[160px] text-xs"
              >
                <option value="">Tidak perlu</option>
                {preview.targetColumns.map((tc) => (
                  <option key={tc.colKey} value={tc.colKey}>
                    {tc.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => setPreview(null)}>
                Batalkan
              </Button>
              <Button variant="primary" disabled={loading} onClick={handleCommit}>
                {loading ? "Menyimpan..." : `Konfirmasi Import (${activeSheet.rowCount} baris)`}
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
