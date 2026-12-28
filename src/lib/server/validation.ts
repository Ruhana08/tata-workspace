import type { ColumnType, TableColumnDTO } from "@/lib/types";

export function slugifyColKey(label: string, fallback = "kolom"): string {
  const cleaned = label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || fallback;
}

export function validateAndCoerceRecord(
  columns: TableColumnDTO[],
  rawData: Record<string, unknown>
): {
  ok: true;
  data: Record<string, string | number | boolean | string[]>;
} | {
  ok: false;
  errors: Record<string, string>;
} {
  const errors: Record<string, string> = {};
  const data: Record<string, string | number | boolean | string[]> = {};

  for (const col of columns) {
    const raw = rawData[col.colKey];

    if (col.dataType === "checkbox") {
      if (typeof raw === "boolean") {
        data[col.colKey] = raw;
      } else {
        const s = String(raw ?? "").trim().toLowerCase();
        data[col.colKey] = ["true", "1", "ya", "yes", "checked"].includes(s);
      }
      continue;
    }

    if (col.dataType === "multiselect") {
      let arr: string[] = [];
      if (Array.isArray(raw)) {
        arr = raw.map((v) => String(v).trim()).filter(Boolean);
      } else if (typeof raw === "string" && raw.trim()) {
        arr = raw
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean);
      }
      if (col.isRequired && arr.length === 0) {
        errors[col.colKey] = `Kolom "${col.label}" wajib dipilih minimal satu.`;
      }
      data[col.colKey] = arr;
      continue;
    }

    const str = String(raw ?? "").trim();
    if (col.isRequired && !str) {
      errors[col.colKey] = `Kolom "${col.label}" wajib diisi.`;
      continue;
    }
    if (!str) {
      data[col.colKey] = "";
      continue;
    }

    switch (col.dataType) {
      case "number":
      case "currency": {
        const normalized = str.replace(/[Rp\s]/gi, "").replace(/\./g, "").replace(/,/g, ".");
        const num = Number(normalized);
        if (!Number.isFinite(num)) {
          errors[col.colKey] = `"${str}" bukan angka yang valid.`;
        } else {
          data[col.colKey] = num;
        }
        break;
      }
      case "email": {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) {
          errors[col.colKey] = `Format email "${str}" tidak valid.`;
        } else {
          data[col.colKey] = str.toLowerCase();
        }
        break;
      }
      case "phone": {
        const digits = str.replace(/\D/g, "");
        if (digits.length < 7 || digits.length > 16) {
          errors[col.colKey] = `Nomor telepon "${str}" tidak valid (7–16 digit).`;
        } else {
          data[col.colKey] = str;
        }
        break;
      }
      case "date": {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) {
          const d = new Date(str);
          if (Number.isNaN(d.getTime())) {
            errors[col.colKey] = `Format tanggal "${str}" tidak valid (YYYY-MM-DD).`;
          } else {
            data[col.colKey] = d.toISOString().slice(0, 10);
          }
        } else {
          data[col.colKey] = str;
        }
        break;
      }
      case "select": {
        if (col.options.length > 0 && !col.options.includes(str)) {
          errors[col.colKey] = `Nilai "${str}" harus salah satu dari: ${col.options.join(", ")}.`;
        } else {
          data[col.colKey] = str;
        }
        break;
      }
      default:
        data[col.colKey] = str;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, data };
}

export function inferColumnType(sampleValues: string[]): { type: ColumnType; options: string[] } {
  const nonEmpty = sampleValues.map((v) => v.trim()).filter(Boolean);
  if (nonEmpty.length === 0) return { type: "text", options: [] };

  if (nonEmpty.every((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))) {
    return { type: "email", options: [] };
  }

  const boolWords = new Set(["true", "false", "ya", "tidak", "yes", "no", "1", "0"]);
  if (nonEmpty.every((v) => boolWords.has(v.toLowerCase()))) {
    return { type: "checkbox", options: [] };
  }

  if (nonEmpty.filter((v) => /^\d{4}-\d{2}-\d{2}/.test(v)).length >= Math.ceil(nonEmpty.length * 0.7)) {
    return { type: "date", options: [] };
  }

  if (
    nonEmpty.filter((v) => {
      const cleaned = v.replace(/[\s\-()+]/g, "");
      return /^(08|628|\+628|0\d{2})/.test(v) && /^\d{9,15}$/.test(cleaned);
    }).length >= Math.ceil(nonEmpty.length * 0.7)
  ) {
    return { type: "phone", options: [] };
  }

  const numMatches = nonEmpty.filter((v) => {
    if (/^(0|62|\+62)/.test(v.replace(/\s+/g, "")) && v.replace(/\D/g, "").length >= 9) return false;
    return /^-?\d+(\.\d+)?$/.test(v.replace(/[Rp\s.,]/gi, ""));
  }).length;
  if (numMatches >= Math.ceil(nonEmpty.length * 0.7)) {
    const hasBig = nonEmpty.some((v) => Number(v.replace(/[^0-9-]/g, "")) >= 10000);
    return { type: hasBig ? "currency" : "number", options: [] };
  }

  const unique = Array.from(new Set(nonEmpty));
  if (unique.length >= 2 && unique.length <= 8 && nonEmpty.length >= 3) {
    return { type: "select", options: unique };
  }

  return { type: "text", options: [] };
}

export function neutralizeSpreadsheetFormula(val: unknown): string | number | boolean {
  if (typeof val === "number" || typeof val === "boolean") return val;
  if (Array.isArray(val)) {
    const joined = val.join(", ");
    return /^[=+\-@\t\r]/.test(joined) ? `'${joined}` : joined;
  }
  const s = String(val ?? "");
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}
