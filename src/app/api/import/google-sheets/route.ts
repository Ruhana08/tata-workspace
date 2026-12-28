import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { getDb, safeJsonParse } from "@/lib/server/db";
import { denyResponse, notFoundResponse, resolveTableAccess } from "@/lib/server/access";
import { inferColumnType, slugifyColKey } from "@/lib/server/validation";

const bodySchema = z.object({
  tableId: z.string(),
  sheetUrl: z.string().url("Masukkan URL Google Sheets yang valid."),
});

function extractSpreadsheetId(url: string): { id: string; gid: string | null } | null {
  const m = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!m) return null;
  const gidMatch = url.match(/[?&#]gid=(\d+)/);
  return { id: m[1], gid: gidMatch ? gidMatch[1] : null };
}

/**
 * Real Google Sheets one-way import endpoint (no fake mock data!).
 * - Uses GOOGLE_SHEETS_API_KEY (official Sheets API v4) if configured in environment variables.
 * - For public link-shared sheets without API key, tries Google's official CSV export endpoint.
 * - Returns clear configuration instructions (HTTP 503 / 400) if sheet is private and API key/OAuth is not configured.
 */
export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "URL tidak valid." }, { status: 400 });
  }

  const ctx = await resolveTableAccess(auth.user, parsed.data.tableId);
  if (!ctx) return notFoundResponse("Tabel tujuan tidak ditemukan.");
  if (!ctx.access.canEditData) return denyResponse("Role Viewer tidak dapat mengimpor data.");

  const extracted = extractSpreadsheetId(parsed.data.sheetUrl);
  if (!extracted) {
    return NextResponse.json(
      { error: "URL bukan tautan Google Sheets yang valid (format: https://docs.google.com/spreadsheets/d/...)." },
      { status: 400 }
    );
  }

  const apiKey = process.env.GOOGLE_SHEETS_API_KEY?.trim();

  try {
    let sheetName = "Sheet1";
    let matrix: string[][] = [];

    if (apiKey) {
      const metaRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${extracted.id}?fields=properties.title,sheets.properties&key=${encodeURIComponent(apiKey)}`
      );
      if (!metaRes.ok) {
        return NextResponse.json(
          {
            error:
              "Google Sheets API tidak dapat mengakses spreadsheet ini. Pastikan spreadsheet dapat dibaca atau periksa GOOGLE_SHEETS_API_KEY / OAuth.",
            requiresConfig: false,
          },
          { status: 400 }
        );
      }
      const meta = (await metaRes.json()) as {
        sheets?: { properties: { sheetId: number; title: string } }[];
      };
      const firstSheet =
        meta.sheets?.find((s) => String(s.properties.sheetId) === extracted.gid) ?? meta.sheets?.[0];
      sheetName = firstSheet?.properties.title ?? "Sheet1";

      const valuesRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${extracted.id}/values/${encodeURIComponent(sheetName)}?key=${encodeURIComponent(apiKey)}`
      );
      const valJson = (await valuesRes.json()) as { values?: string[][] };
      matrix = valJson.values ?? [];
    } else {
      // Try public CSV export URL for spreadsheets shared as "Anyone with the link can view"
      const exportUrl = `https://docs.google.com/spreadsheets/d/${extracted.id}/export?format=csv${
        extracted.gid ? `&gid=${extracted.gid}` : ""
      }`;
      const csvRes = await fetch(exportUrl, { redirect: "follow" });
      const contentType = csvRes.headers.get("content-type") ?? "";
      if (!csvRes.ok || contentType.includes("text/html")) {
        return NextResponse.json(
          {
            error:
              "Spreadsheet tidak dapat diakses publik dan GOOGLE_SHEETS_API_KEY / OAuth belum dikonfigurasi di server. Aktifkan 'Siapa saja dengan link dapat melihat' atau tambahkan GOOGLE_SHEETS_API_KEY di .env.local.",
            requiresConfig: true,
          },
          { status: 503 }
        );
      }
      const csvText = await csvRes.text();
      const wb = XLSX.read(csvText, { type: "string", cellFormula: false });
      const ws = wb.Sheets[wb.SheetNames[0]];
      matrix = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, defval: "" });
      sheetName = "Google Sheet";
    }

    if (matrix.length < 1) {
      return NextResponse.json({ error: "Google Sheet kosong atau tidak memiliki baris header." }, { status: 400 });
    }

    const headers = matrix[0].map((h, i) => String(h ?? "").trim() || `Kolom ${i + 1}`);
    const rows = matrix
      .slice(1)
      .filter((r) => r.some((cell) => String(cell ?? "").trim() !== ""))
      .map((r) => {
        const obj: Record<string, string> = {};
        headers.forEach((h, idx) => {
          obj[h] = String(r[idx] ?? "").trim();
        });
        return obj;
      });

    const db = getDb();
    const tableCols = await db
      .prepare("SELECT col_key, label, data_type, options_json FROM table_columns WHERE table_id = ? ORDER BY sort_order ASC")
      .all(parsed.data.tableId) as { col_key: string; label: string; data_type: string; options_json: string }[];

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
      return {
        header,
        suggestedType: inferred.type,
        suggestedOptions: inferred.options,
        matchedColKey: matched?.col_key ?? null,
        matchedLabel: matched?.label ?? null,
        isRecognized: Boolean(matched),
        isNoisy: /^(cap waktu|timestamp|column \d+|kolom \d+)/i.test(header),
        sampleValue: sample.find(Boolean) ?? "",
      };
    });

    return NextResponse.json({
      fileName: `Google Sheets (${extracted.id.slice(0, 8)}...)`,
      sheets: [{ sheetName, rowCount: rows.length, detectedColumns, rows: rows.slice(0, 200) }],
      targetColumns: tableCols.map((tc) => ({
        colKey: tc.col_key,
        label: tc.label,
        dataType: tc.data_type,
        options: safeJsonParse<string[]>(tc.options_json, []),
      })),
    });
  } catch (err) {
    console.error("Google Sheets fetch error:", err);
    return NextResponse.json(
      {
        error:
          "Gagal menghubungi Google Sheets. Pastikan koneksi internet server aktif dan spreadsheet dapat diakses atau konfigurasi GOOGLE_SHEETS_API_KEY di .env.local.",
        requiresConfig: !apiKey,
      },
      { status: 503 }
    );
  }
}
