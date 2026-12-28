import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { denyResponse, notFoundResponse, resolveSubprojectAccess } from "@/lib/server/access";
import {
  loadSubprojectCatalog,
  parseMenuExpression,
  parseWhatsAppLines,
} from "@/lib/server/menu-matcher";
import {
  matchBuyerAgainstExisting,
  type ExistingOrderLite,
} from "@/lib/server/buyer-matcher";

const MAX_MB = Number(process.env.MAX_UPLOAD_MB || 10);

function detectCol(headers: string[], patterns: RegExp[]): string {
  return headers.find((h) => patterns.some((p) => p.test(h.toLowerCase()))) ?? "";
}

async function loadExistingOrdersLite(subId: string): Promise<ExistingOrderLite[]> {
  const db = getDb();
  const rows = await db
    .prepare(
      `SELECT o.id, o.buyer_name, o.phone, o.menu_name, o.variant_name, o.qty, o.unit_cost, o.unit_price,
              o.status_id, s.label AS status_label, s.color AS status_color, s.payment_bucket AS status_payment_bucket
       FROM order_items o
       LEFT JOIN subproject_statuses s ON s.id = o.status_id
       WHERE o.subproject_id = ?
       ORDER BY o.buyer_name ASC`
    )
    .all<Record<string, unknown>>(subId);

  return rows.map((r) => {
    const rawBucket = String(r.status_payment_bucket ?? "unpaid");
    const bucket: "paid" | "unpaid" | "ignored" =
      rawBucket === "paid" || rawBucket === "ignored" ? rawBucket : "unpaid";
    return {
      id: String(r.id),
      buyerName: String(r.buyer_name),
      phone: String(r.phone ?? ""),
      menuName: String(r.menu_name),
      variantName: r.variant_name ? String(r.variant_name) : null,
      qty: Number(r.qty ?? 1),
      unitCost: Number(r.unit_cost ?? 0),
      unitPrice: Number(r.unit_price ?? 0),
      statusId: r.status_id ? String(r.status_id) : null,
      statusLabel: r.status_label ? String(r.status_label) : null,
      statusColor: r.status_color ? String(r.status_color) : null,
      statusPaymentBucket: bucket,
    };
  });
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

  const [{ catalog, aliases }, existingOrders] = await Promise.all([
    loadSubprojectCatalog(subId, ctx.access.id),
    loadExistingOrdersLite(subId),
  ]);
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

      return NextResponse.json({
        fileName: file.name,
        sheets,
        catalog,
        existingOrders,
      });
    }

    const body = (await req.json()) as Record<string, unknown>;

    // Mode 2: Paste WhatsApp Chat Text
    if (body.mode === "paste") {
      const text = String(body.text ?? "").trim();
      if (!text) {
        return NextResponse.json({ error: "Tempelkan minimal 1 baris pesanan terlebih dahulu." }, { status: 400 });
      }
      const parsedLines = parseWhatsAppLines(text, catalog, aliases);
      const flatItems = parsedLines.flatMap((line, lineIdx) => {
        const existingMatch = matchBuyerAgainstExisting(line.buyerName, line.phone, existingOrders);
        return line.items.map((item, itemIdx) => ({
          tempId: `wa_${lineIdx}_${itemIdx}`,
          buyerName: line.buyerName,
          phone: line.phone,
          note: "",
          ...item,
          existingMatch,
        }));
      });
      return NextResponse.json({ items: flatItems, catalog, existingOrders });
    }

    // Mode 3: Smart-Match Rows from Selected Excel Columns (supports fixedCatalogKey & upsert-only mode)
    if (body.mode === "rows") {
      const rows = (body.rows ?? []) as Record<string, string>[];
      const map = (body.columnMap ?? {}) as {
        buyerCol?: string;
        phoneCol?: string;
        menuCol?: string;
        qtyCol?: string;
        noteCol?: string;
      };
      const fixedCatalogKey = typeof body.fixedCatalogKey === "string" ? body.fixedCatalogKey.trim() : "";
      const allowEmptyMenu = Boolean(body.allowEmptyMenu);

      if (!fixedCatalogKey && !map.menuCol && !allowEmptyMenu) {
        return NextResponse.json(
          { error: "Pilih kolom Menu / Varian, atau pilih opsi Tetapkan 1 Menu untuk Semua Baris." },
          { status: 400 }
        );
      }

      const fixedItem = fixedCatalogKey
        ? catalog.find((c) => c.catalogKey === fixedCatalogKey) ?? null
        : null;

      if (fixedCatalogKey && !fixedItem) {
        return NextResponse.json({ error: "Menu tetap yang dipilih tidak ditemukan di katalog." }, { status: 400 });
      }

      const flatItems = rows.flatMap((row, rIdx) => {
        const buyerName = (map.buyerCol ? row[map.buyerCol] : "")?.trim() || `Pembeli #${rIdx + 1}`;
        const phone = (map.phoneCol ? row[map.phoneCol] : "")?.trim() || "";
        const rawQty = map.qtyCol ? Number(String(row[map.qtyCol] ?? "").replace(/[^\d]/g, "")) : 1;
        const fallbackQty = Number.isFinite(rawQty) && rawQty >= 1 ? rawQty : 1;
        const note = (map.noteCol ? row[map.noteCol] : "")?.trim() || "";
        const existingMatch = matchBuyerAgainstExisting(buyerName, phone, existingOrders);

        // Case A: Fixed single menu applied to every row (spreadsheet has no Menu column)
        if (fixedItem) {
          return [
            {
              tempId: `xl_${rIdx}_0`,
              buyerName,
              phone,
              note,
              rawText: fixedItem.displayLabel,
              normalizedText: "",
              qty: fallbackQty,
              matched: true,
              confidence: "exact" as const,
              catalogKey: fixedItem.catalogKey,
              menuType: fixedItem.menuType,
              menuId: fixedItem.menuId,
              menuName: fixedItem.menuName,
              variantId: fixedItem.variantId,
              variantName: fixedItem.variantName,
              unitCost: fixedItem.unitCost,
              unitPrice: fixedItem.unitPrice,
              existingMatch,
            },
          ];
        }

        // Case B: Upsert-only mode without menu column (e.g. GForm payment confirmations!)
        if (!map.menuCol && allowEmptyMenu) {
          const matchedExisting = existingMatch.orderId
            ? existingOrders.find((o) => o.id === existingMatch.orderId) ?? null
            : null;
          return [
            {
              tempId: `xl_${rIdx}_0`,
              buyerName,
              phone,
              note,
              rawText: matchedExisting ? matchedExisting.menuName : "—",
              normalizedText: "",
              qty: matchedExisting ? matchedExisting.qty : fallbackQty,
              matched: Boolean(matchedExisting),
              confidence: matchedExisting ? ("exact" as const) : ("none" as const),
              catalogKey: null,
              menuType: "custom" as const,
              menuId: null,
              menuName: matchedExisting ? matchedExisting.menuName : "(Belum dipilih)",
              variantId: null,
              variantName: matchedExisting ? matchedExisting.variantName : null,
              unitCost: matchedExisting ? matchedExisting.unitCost : 0,
              unitPrice: matchedExisting ? matchedExisting.unitPrice : 0,
              existingMatch,
            },
          ];
        }

        // Case C: Normal spreadsheet column smart-match
        const rawMenu = (row[map.menuCol!] ?? "").trim();
        if (!rawMenu) return [];

        const chunks = parseMenuExpression(rawMenu, fallbackQty, catalog, aliases);
        return chunks.map((chunk, cIdx) => ({
          tempId: `xl_${rIdx}_${cIdx}`,
          buyerName,
          phone,
          note,
          ...chunk,
          existingMatch,
        }));
      });

      return NextResponse.json({ items: flatItems, catalog, existingOrders });
    }

    return NextResponse.json({ error: "Mode preview tidak dikenali." }, { status: 400 });
  } catch (err) {
    console.error("Smart preview error:", err);
    return NextResponse.json({ error: "Gagal memproses data pesanan." }, { status: 400 });
  }
}
