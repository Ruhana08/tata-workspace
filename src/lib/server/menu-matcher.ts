import { getDb } from "./db";

export interface CatalogItem {
  catalogKey: string; // e.g. "bundle:bnd_p6:" or "product:prod_1:var_cokelat"
  menuType: "product" | "bundle";
  menuId: string;
  menuName: string;
  variantId: string | null;
  variantName: string | null;
  displayLabel: string;
  unitCost: number;
  unitPrice: number;
}

export interface AliasRow {
  id: string;
  aliasText: string;
  menuType: "product" | "bundle";
  menuId: string;
  menuName: string;
  variantId: string | null;
  variantName: string | null;
}

export interface ParsedMenuChunk {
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

export function normalizeText(s: string): string {
  return String(s || "")
    .toLowerCase()
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, " ") // strip emojis
    .replace(/\b\d+\s*(k|rb|ribu)\b/gi, " ") // strip "10k", "15rb"
    .replace(/\brp\.?\s*[\d.,]+/gi, " ") // strip "Rp 15.000"
    .replace(/coklat/g, "cokelat")
    .replace(/tiramisyu|tiramisuu/g, "tiramisu")
    .replace(/bery\b/g, "berry")
    .replace(/vanila/g, "vanilla")
    .replace(/stroberi|strawbery/g, "strawberry")
    .replace(/maca\b|matchaa/g, "matcha")
    .replace(/pkt\b/g, "paket")
    .replace(/donat\b/g, "donuts")
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function loadSubprojectCatalog(subId: string, projectId: string): Promise<{
  catalog: CatalogItem[];
  aliases: AliasRow[];
}> {
  const db = getDb();
  const products = await db
    .prepare("SELECT * FROM products WHERE subproject_id = ? ORDER BY sort_order ASC, created_at ASC")
    .all<Record<string, unknown>>(subId);
  const variants = await db
    .prepare(
      `SELECT v.* FROM product_variants v
       JOIN products p ON p.id = v.product_id
       WHERE p.subproject_id = ?
       ORDER BY v.sort_order ASC`
    )
    .all<Record<string, unknown>>(subId);
  const bundles = await db
    .prepare("SELECT * FROM bundles WHERE subproject_id = ? ORDER BY created_at ASC")
    .all<Record<string, unknown>>(subId);

  const varsByProd = new Map<string, Record<string, unknown>[]>();
  for (const v of variants) {
    const pid = String(v.product_id);
    if (!varsByProd.has(pid)) varsByProd.set(pid, []);
    varsByProd.get(pid)!.push(v);
  }

  const catalog: CatalogItem[] = [];

  for (const b of bundles) {
    const id = String(b.id);
    const name = String(b.name);
    let comp = "";
    try {
      const items = JSON.parse(String(b.items_json || "[]")) as { qty: number; productName: string; variantName?: string }[];
      comp = items.map((i) => `${i.qty}× ${i.variantName || i.productName}`).join(", ");
    } catch {
      comp = "";
    }
    catalog.push({
      catalogKey: `bundle:${id}:`,
      menuType: "bundle",
      menuId: id,
      menuName: name,
      variantId: null,
      variantName: comp || null,
      displayLabel: `${name} (Bundle)`,
      unitCost: Number(b.cost_price ?? 0),
      unitPrice: Number(b.price ?? 0),
    });
  }

  for (const p of products) {
    const pid = String(p.id);
    const pname = String(p.name);
    const pCost = Number(p.cost_price ?? 0);
    const pReseller = Number(p.reseller_price ?? p.base_price ?? 0);
    const pVars = varsByProd.get(pid) ?? [];

    if (pVars.length === 0) {
      catalog.push({
        catalogKey: `product:${pid}:`,
        menuType: "product",
        menuId: pid,
        menuName: pname,
        variantId: null,
        variantName: null,
        displayLabel: pname,
        unitCost: pCost,
        unitPrice: pReseller,
      });
    } else {
      for (const v of pVars) {
        const vid = String(v.id);
        const vname = String(v.name);
        catalog.push({
          catalogKey: `product:${pid}:${vid}`,
          menuType: "product",
          menuId: pid,
          menuName: pname,
          variantId: vid,
          variantName: vname,
          displayLabel: `${pname} — ${vname}`,
          unitCost: pCost + Number(v.cost_adjustment ?? 0),
          unitPrice: pReseller + Number(v.price_adjustment ?? 0),
        });
      }
    }
  }

  const aliasRows = await db
    .prepare("SELECT * FROM menu_aliases WHERE project_id = ?")
    .all<Record<string, unknown>>(projectId);

  const aliases: AliasRow[] = aliasRows.map((a) => ({
    id: String(a.id),
    aliasText: String(a.alias_text),
    menuType: String(a.menu_type) as "product" | "bundle",
    menuId: String(a.menu_id),
    menuName: String(a.menu_name),
    variantId: a.variant_id ? String(a.variant_id) : null,
    variantName: a.variant_name ? String(a.variant_name) : null,
  }));

  return { catalog, aliases };
}

function tokenOverlapScore(a: string, b: string): number {
  const ta = new Set(a.split(" ").filter((t) => t.length >= 2));
  const tb = new Set(b.split(" ").filter((t) => t.length >= 2));
  if (ta.size === 0 || tb.size === 0) return 0;
  let hits = 0;
  for (const x of ta) {
    if (tb.has(x)) {
      hits++;
    } else {
      for (const y of tb) {
        if (y.includes(x) || x.includes(y)) {
          hits += 0.7;
          break;
        }
      }
    }
  }
  return hits / Math.max(ta.size, tb.size);
}

export function matchSingleMenu(
  rawText: string,
  catalog: CatalogItem[],
  aliases: AliasRow[]
): { item: CatalogItem | null; confidence: "alias" | "exact" | "fuzzy" | "none" } {
  const norm = normalizeText(rawText);
  if (!norm) return { item: null, confidence: "none" };

  // 1. Saved alias lookup (highest priority)
  const alias = aliases.find((a) => a.aliasText === norm);
  if (alias) {
    const key = `${alias.menuType}:${alias.menuId}:${alias.variantId ?? ""}`;
    const found = catalog.find((c) => c.catalogKey === key);
    if (found) return { item: found, confidence: "alias" };
  }

  // 2. Exact normalized match against bundle/product/variant
  for (const c of catalog) {
    const targets = [
      normalizeText(c.menuName),
      normalizeText(c.variantName ?? ""),
      normalizeText(`${c.menuName} ${c.variantName ?? ""}`),
    ].filter(Boolean);
    if (targets.includes(norm)) {
      return { item: c, confidence: "exact" };
    }
  }

  // 3. Fuzzy / substring match (prefer longer specific label)
  let best: CatalogItem | null = null;
  let bestScore = 0;
  for (const c of catalog) {
    const candidates = [
      c.menuType === "bundle" ? normalizeText(c.menuName) : "",
      c.variantName && c.menuType === "product" ? normalizeText(c.variantName) : "",
      normalizeText(`${c.menuName} ${c.variantName ?? ""}`),
    ].filter(Boolean);

    for (const cand of candidates) {
      if (cand.length >= 3 && (norm.includes(cand) || cand.includes(norm))) {
        const lenScore = 0.65 + Math.min(cand.length, norm.length) / Math.max(cand.length, norm.length) * 0.3;
        if (lenScore > bestScore) {
          bestScore = lenScore;
          best = c;
        }
      }
      const overlap = tokenOverlapScore(norm, cand);
      if (overlap >= 0.6 && overlap > bestScore) {
        bestScore = overlap;
        best = c;
      }
    }
  }

  if (best && bestScore >= 0.6) {
    return { item: best, confidence: "fuzzy" };
  }

  return { item: null, confidence: "none" };
}

/**
 * Splits a messy cell or chat order string like:
 * - "Tiramisyu 10k, Vanilla berry 10k"
 * - "2x Paket 6 Donuts, 1 Matcha"
 * - "-vanila bery 1, tiramisyu 1"
 */
export function parseMenuExpression(
  rawExpr: string,
  fallbackQty: number,
  catalog: CatalogItem[],
  aliases: AliasRow[]
): ParsedMenuChunk[] {
  const cleaned = String(rawExpr || "")
    .replace(/\r?\n/g, ",")
    .replace(/^[\s\-•*]+/, "")
    .trim();

  if (!cleaned) {
    return [];
  }

  // Split by comma, semicolon, or " + " / " & "
  const parts = cleaned
    .split(/[,;\n]+|\s+\+\s+/)
    .map((p) => p.replace(/^[\s\-•*]+/, "").trim())
    .filter(Boolean);

  // If a single string without qty, use fallbackQty from spreadsheet Qty column
  const useFallbackForSingle = parts.length === 1;

  return parts.map((part) => {
    let qty = useFallbackForSingle ? Math.max(1, fallbackQty) : 1;
    let namePart = part;

    // Leading qty: "2x Paket Mix", "2 Paket 6", "3 pcs Matcha"
    const leadMatch = part.match(/^(\d+)\s*(?:x|×|pcs|box|pack|porsi|paket)?\s+(.+)$/i);
    // Trailing qty: "Matcha 2", "Paket Mix x3", "Tiramisyu 10k 2"
    const trailMatch = part.match(/^(.+?)\s+(?:x|×)?\s*(\d+)\s*(?:pcs|box|pack|porsi)?$/i);

    if (leadMatch && !/^(paket)\s/i.test(part)) {
      const n = Number(leadMatch[1]);
      if (n >= 1 && n <= 999) {
        qty = n;
        namePart = leadMatch[2].trim();
      }
    } else if (trailMatch) {
      const n = Number(trailMatch[2]);
      const left = trailMatch[1].trim();
      // Guard against "Paket 3" or "Paket 6" being parsed as qty!
      const isBundleNum = /\b(paket|isi|box)\s*$/i.test(left);
      if (!isBundleNum && n >= 1 && n <= 999 && left.length >= 2) {
        qty = n;
        namePart = left;
      }
    }

    const { item, confidence } = matchSingleMenu(namePart, catalog, aliases);
    return {
      rawText: part,
      normalizedText: normalizeText(namePart),
      qty,
      matched: Boolean(item),
      confidence,
      catalogKey: item?.catalogKey ?? null,
      menuType: item?.menuType ?? "custom",
      menuId: item?.menuId ?? null,
      menuName: item?.menuName ?? namePart,
      variantId: item?.variantId ?? null,
      variantName: item?.variantName ?? null,
      unitCost: item?.unitCost ?? 0,
      unitPrice: item?.unitPrice ?? 0,
    };
  });
}

/**
 * Parses WhatsApp chat lines like:
 * "Nadia - Paket Mix 2, Matcha 1"
 * "Bima (08123456789): 2x Paket 6"
 * "1. Citra - Cokelat 3"
 */
export function parseWhatsAppLines(
  text: string,
  catalog: CatalogItem[],
  aliases: AliasRow[]
): {
  buyerName: string;
  phone: string;
  rawLine: string;
  items: ParsedMenuChunk[];
}[] {
  const lines = text
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.replace(/^\d+[.)]\s*/, "").replace(/^[\-•*]\s*/, "").trim())
    .filter((l) => l.length >= 3);

  return lines.map((rawLine) => {
    let buyerName = "Pembeli";
    let phone = "";
    let menuExpr = rawLine;

    // Split buyer and order expression by " - ", ":", " = ", or " | "
    const sepMatch = rawLine.match(/^(.+?)\s*(?:\s[-–—]\s|:\s+|\s=\s|\s\|\s)\s*(.+)$/);
    if (sepMatch) {
      let left = sepMatch[1].trim();
      menuExpr = sepMatch[2].trim();

      const phoneMatch = left.match(/(\+?62|08)[\d\s\-]{6,15}/);
      if (phoneMatch) {
        phone = phoneMatch[0].replace(/[\s\-]/g, "");
        left = left.replace(phoneMatch[0], "").replace(/[()]/g, "").trim();
      }
      if (left) buyerName = left;
    }

    const items = parseMenuExpression(menuExpr, 1, catalog, aliases);
    return { buyerName, phone, rawLine, items };
  });
}
