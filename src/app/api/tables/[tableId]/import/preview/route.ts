import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireUser } from "@/lib/server/auth";
import { getDb, safeJsonParse } from "@/lib/server/db";
import { denyResponse, notFoundResponse, resolveTableAccess } from "@/lib/server/access";
import { inferColumnType, slugifyColKey } from "@/lib/server/validation";

const MAX_MB = Number(process.env.MAX_UPLOAD_MB || 10);

function formatRawCell(val: unknown): string {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  const s = String(val ?? "").trim();
  if (/^[A-Za-z]{3}\s+[A-Za-z]{3}\s+\d{1,2}\s+\d{4}\s+\d{2}:\d{2}/.test(s)) {
    const d = new Date(s.replace(/\s*\(.*\)\s*$/, ""));
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  return s;
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ tableId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { tableId } = await params;

  const ctx = await resolveTableAccess(auth.user, tableId);
  if (!ctx) return notFoundResponse();
  if (!ctx.access.canEditData) return denyResponse("Role Viewer tidak dapat mengimpor data.");

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Pilih file XLSX atau CSV terlebih dahulu." }, { status: 400 });
    }

    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!ext || !["xlsx", "csv"].includes(ext)) {
      return NextResponse.json({ error: "Format file tidak didukung. Gunakan file .xlsx atau .csv." }, { status: 400 });
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      return NextResponse.json({ error: `Ukuran file melebihi batas ${MAX_MB} MB.` }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const workbook = XLSX.read(buffer, {
      type: "buffer",
      cellFormula: false, // Security: never evaluate spreadsheet formulas
      cellDates: true,
    });

    if (workbook.SheetNames.length === 0) {
      return NextResponse.json({ error: "File tidak memiliki sheet yang dapat dibaca." }, { status: 400 });
    }

    const db = getDb();
    const tableCols = await db
      .prepare("SELECT col_key, label, data_type, options_json FROM table_columns WHERE table_id = ? ORDER BY sort_order ASC")
      .all(tableId) as { col_key: string; label: string; data_type: string; options_json: string }[];

    const sheets = workbook.SheetNames.map((sheetName) => {
      const ws = workbook.Sheets[sheetName];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "" });
      const headers = (matrix[0] ?? []).map((h, i) => String(h ?? "").trim() || `Kolom ${i + 1}`);
      const rows = matrix
        .slice(1)
        .filter((r) => r.some((cell) => formatRawCell(cell) !== ""))
        .map((r) => {
          const obj: Record<string, string> = {};
          headers.forEach((h, idx) => {
            obj[h] = formatRawCell(r[idx]);
          });
          return obj;
        });

      const detectedColumns = headers.map((header) => {
        const sample = rows.slice(0, 20).map((r) => r[header] ?? "");
        const inferred = inferColumnType(sample);
        const hNorm = slugifyColKey(header);
        const matched = tableCols.find(
          (tc) =>
            tc.col_key === hNorm ||
            tc.label.toLowerCase() === header.toLowerCase() ||
            slugifyColKey(tc.label) === hNorm
        );
        const lower = header.toLowerCase();
        const isNoisy =
          /^(cap waktu|timestamp|column \d+|kolom \d+|unnamed)/.test(lower) ||
          sample.every((v) => !v.trim());

        return {
          header,
          suggestedType: inferred.type,
          suggestedOptions: inferred.options,
          matchedColKey: matched?.col_key ?? null,
          matchedLabel: matched?.label ?? null,
          isRecognized: Boolean(matched),
          isNoisy,
          sampleValue: sample.find(Boolean) ?? "",
        };
      });

      return {
        sheetName,
        rowCount: rows.length,
        detectedColumns,
        rows: rows.slice(0, 200),
      };
    });

    return NextResponse.json({
      fileName: file.name,
      sheets,
      targetColumns: tableCols.map((tc) => ({
        colKey: tc.col_key,
        label: tc.label,
        dataType: tc.data_type,
        options: safeJsonParse<string[]>(tc.options_json, []),
      })),
    });
  } catch (err) {
    console.error("Import preview error:", err);
    return NextResponse.json(
      { error: "File rusak atau tidak dapat dibaca. Pastikan format XLSX/CSV valid." },
      { status: 400 }
    );
  }
}
