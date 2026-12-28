export interface ExistingOrderLite {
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

export interface BuyerMatchResult {
  orderId: string | null;
  confidence: "phone" | "name" | "fuzzy" | "none";
  matchedBuyerName: string | null;
  currentStatusLabel: string | null;
  currentPaymentBucket: "paid" | "unpaid" | "ignored" | null;
}

export function normalizeBuyerName(raw: string): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizePhoneDigits(raw: string): string {
  let digits = String(raw || "").replace(/[^\d]/g, "");
  if (!digits || digits.length < 7) return "";
  if (digits.startsWith("62")) digits = "0" + digits.slice(2);
  return digits;
}

function fuzzyNameScore(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;

  const ta = a.split(" ").filter(Boolean);
  const tb = b.split(" ").filter(Boolean);
  if (ta.length === 0 || tb.length === 0) return 0;

  // Handle abbreviation like "m fachri" vs "muhammad fachri"
  if (ta.length >= 2 && tb.length >= 2 && ta[ta.length - 1] === tb[tb.length - 1]) {
    const firstA = ta[0];
    const firstB = tb[0];
    if (
      (firstA.length === 1 && firstB.startsWith(firstA)) ||
      (firstB.length === 1 && firstA.startsWith(firstB))
    ) {
      return 0.85;
    }
  }

  // Substring containment for reasonably long names
  const minLen = Math.min(a.length, b.length);
  const maxLen = Math.max(a.length, b.length);
  if (minLen >= 6 && (a.includes(b) || b.includes(a))) {
    return 0.72 + (minLen / maxLen) * 0.2;
  }

  // Token overlap (tokens >= 2 chars)
  const sa = new Set(ta.filter((t) => t.length >= 2));
  const sb = new Set(tb.filter((t) => t.length >= 2));
  if (sa.size === 0 || sb.size === 0) return 0;

  let hits = 0;
  for (const x of sa) {
    if (sb.has(x)) {
      hits += 1;
    } else {
      for (const y of sb) {
        if (x.length >= 4 && y.length >= 4 && (x.startsWith(y.slice(0, 4)) || y.startsWith(x.slice(0, 4)))) {
          hits += 0.65;
          break;
        }
      }
    }
  }
  return hits / Math.max(sa.size, sb.size);
}

export function matchBuyerAgainstExisting(
  buyerName: string,
  phone: string,
  existingOrders: ExistingOrderLite[]
): BuyerMatchResult {
  if (existingOrders.length === 0) {
    return {
      orderId: null,
      confidence: "none",
      matchedBuyerName: null,
      currentStatusLabel: null,
      currentPaymentBucket: null,
    };
  }

  const normPhone = normalizePhoneDigits(phone);
  const normName = normalizeBuyerName(buyerName);

  // 1. Exact phone match (strongest identifier)
  if (normPhone) {
    const hit = existingOrders.find((o) => normalizePhoneDigits(o.phone) === normPhone);
    if (hit) {
      return {
        orderId: hit.id,
        confidence: "phone",
        matchedBuyerName: hit.buyerName,
        currentStatusLabel: hit.statusLabel,
        currentPaymentBucket: hit.statusPaymentBucket,
      };
    }
  }

  // 2. Exact normalized name match
  if (normName && normName.length >= 2) {
    const hit = existingOrders.find((o) => normalizeBuyerName(o.buyerName) === normName);
    if (hit) {
      return {
        orderId: hit.id,
        confidence: "name",
        matchedBuyerName: hit.buyerName,
        currentStatusLabel: hit.statusLabel,
        currentPaymentBucket: hit.statusPaymentBucket,
      };
    }
  }

  // 3. Fuzzy name match (suggest only — user can verify)
  let best: ExistingOrderLite | null = null;
  let bestScore = 0;
  for (const o of existingOrders) {
    const score = fuzzyNameScore(normName, normalizeBuyerName(o.buyerName));
    if (score >= 0.72 && score > bestScore) {
      bestScore = score;
      best = o;
    }
  }
  if (best) {
    return {
      orderId: best.id,
      confidence: "fuzzy",
      matchedBuyerName: best.buyerName,
      currentStatusLabel: best.statusLabel,
      currentPaymentBucket: best.statusPaymentBucket,
    };
  }

  return {
    orderId: null,
    confidence: "none",
    matchedBuyerName: null,
    currentStatusLabel: null,
    currentPaymentBucket: null,
  };
}
