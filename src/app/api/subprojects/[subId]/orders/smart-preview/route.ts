import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireUser } from "@/lib/server/auth";
import { denyResponse, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";
import {
  loadSubprojectCatalog,
  parseMenuExpression,
  parseWhatsAppLines,
} from "@/lib/server/menu-matcher";

const MAX_MB = Number(process.env.MAX_UPLOAD_MB || 10);

function detectCol(headers: string[], patterns: RegExp[]): string {
  return headers.find((h) => patterns.some((p) => p.test(h.toLowerCase()))) ?? "";
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ subId: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;
  const { subId } = await params;

  const ctx = await resolveSubprojectAccess(auth.user, subId);
  if (!ctx) return notFoundResponse();
  if (!ctx.access.canEditData) return denyResponse("Role Viewer tidak dapat mengimpor pesanan.");

  const { catalog, aliases } = await loadSubprojectCatalog(subId, ctx.access.id);
  const contentType = req.headers.get("content-type") ?? "";

  try {
    // Mode 1: Multipart File Upload (XLSX / CSV) — returns sheets & suggested column map
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "Pilih file .xlsx atau .csv terlebih dahulu." }, { status: 400 });
      }
      const ext = file.name.split(".").pop()?.toLowerCase();
      if (!ext || !["xlsx", "csv"].includes(ext)) {
        return NextResponse.json({ error: "Format harus .xlsx atau .csv." }, { status: 400 });
      }
      if (file.size > MAX_MB * 1024 * 1024) {
        return NextResponse.json({ error: `Ukuran file maksimal ${MAX_MB} MB.` }, { status: 400 });
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const wb = XLSX.read(buffer, { type: "buffer", cellFormula: false, cellDates: true });
      if (wb.SheetNames.length === 0) {
        return NextResponse.json({ error: "File tidak memiliki sheet." }, { status: 400 });
      }

      const sheets = wb.SheetNames.map((sheetName) => {
        const ws = wb.Sheets[sheetName];
        const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "" });
        const headers = (matrix[0] ?? []).map((h, i) => String(h ?? "").trim() || `Kolom ${i + 1}`);
        const rows = matrix
          .slice(1)
          .filter((r) => r.some((cell) => String(cell ?? "").trim() !== ""))
          .slice(0, 200)
          .map((r) => {
            const obj: Record<string, string> = {};
            headers.forEach((h, idx) => {
              const v = r[idx];
              obj[h] = v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? "").trim();
            });
            return obj;
          });

        const suggestedMap = {
          buyerCol: detectCol(headers, [/nama/, /pembeli/, /pemesan/, /buyer/, /customer/]),
          phoneCol: detectCol(headers, [/telp/, /telepon/, /hp/, /wa/, /whatsapp/, /phone/, /nomor/, /no\./]),
          menuCol: detectCol(headers, [/varian/, /menu/, /pesanan/, /produk/, /paket/, /order/, /item/, /rasa/]),
          qtyCol: detectCol(headers, [/qty/, /jumlah/, /jml/, /banyak/, /count/]),
          noteCol: detectCol(headers, [/ket/, /catatan/, /note/, /alamat/, /divisi/]),
        };

        return { sheetName, headers, rowCount: rows.length, rows, suggestedMap };
      });

      return NextResponse.json({ fileName: file.name, sheets, catalog });
    }

    const body = (await req.json()) as Record<string, unknown>;

    // Mode 2: Paste WhatsApp Chat Text
    if (body.mode === "paste") {
      const text = String(body.text ?? "").trim();
      if (!text) {
        return NextResponse.json({ error: "Tempelkan minimal 1 baris pesanan terlebih dahulu." }, { status: 400 });
      }
      const parsedLines = parseWhatsAppLines(text, catalog, aliases);
      const flatItems = parsedLines.flatMap((line, lineIdx) =>
        line.items.map((item, itemIdx) => ({
          tempId: `wa_${lineIdx}_${itemIdx}`,
          buyerName: line.buyerName,
          phone: line.phone,
          note: "",
          ...item,
        }))
      );
      return NextResponse.json({ items: flatItems, catalog });
    }

    // Mode 3: Smart-Match Rows from Selected Excel Columns
    if (body.mode === "rows") {
      const rows = (body.rows ?? []) as Record<string, string>[];
      const map = (body.columnMap ?? {}) as {
        buyerCol?: string;
        phoneCol?: string;
        menuCol?: string;
        qtyCol?: string;
        noteCol?: string;
      };
      if (!map.menuCol) {
        return NextResponse.json({ error: "Pilih kolom yang berisi Menu / Varian." }, { status: 400 });
      }

      const flatItems = rows.flatMap((row, rIdx) => {
        const buyerName = (map.buyerCol ? row[map.buyerCol] : "")?.trim() || `Pembeli #${rIdx + 1}`;
        const phone = (map.phoneCol ? row[map.phoneCol] : "")?.trim() || "";
        const rawMenu = (row[map.menuCol!] ?? "").trim();
        const rawQty = map.qtyCol ? Number(String(row[map.qtyCol] ?? "").replace(/[^\d]/g, "")) : 1;
        const fallbackQty = Number.isFinite(rawQty) && rawQty >= 1 ? rawQty : 1;
        const note = (map.noteCol ? row[map.noteCol] : "")?.trim() || "";

        if (!rawMenu) return [];

        const chunks = parseMenuExpression(rawMenu, fallbackQty, catalog, aliases);
        return chunks.map((chunk, cIdx) => ({
          tempId: `xl_${rIdx}_${cIdx}`,
          buyerName,
          phone,
          note,
          ...chunk,
        }));
      });

      return NextResponse.json({ items: flatItems, catalog });
    }

    return NextResponse.json({ error: "Mode preview tidak dikenali." }, { status: 400 });
  } catch (err) {
    console.error("Smart preview error:", err);
    return NextResponse.json({ error: "Gagal memproses data pesanan." }, { status: 400 });
  }
}
