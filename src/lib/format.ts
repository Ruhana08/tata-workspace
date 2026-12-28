import type { TableColumnDTO } from "./types";

export function formatCurrency(value: unknown): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return "Rp 0";
  return "Rp " + Math.round(n).toLocaleString("id-ID");
}

export function formatCellDisplay(
  col: TableColumnDTO,
  raw: string | number | boolean | string[] | undefined
): string {
  if (col.dataType === "checkbox") return raw ? "Ya" : "Tidak";
  if (col.dataType === "multiselect") {
    return Array.isArray(raw) && raw.length > 0 ? raw.join(", ") : "—";
  }
  if (raw === undefined || raw === null || raw === "") return "—";
  if (col.dataType === "currency") return formatCurrency(raw);
  if (col.dataType === "number") {
    const n = Number(raw);
    return Number.isFinite(n) ? n.toLocaleString("id-ID") : String(raw);
  }
  if (col.dataType === "date") {
    const d = new Date(String(raw));
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
    }
  }
  return String(raw);
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return "Baru saja";
  if (diffMin < 60) return `${diffMin} menit lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay} hari lalu`;
  return new Date(iso).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

export function getInitials(name: string): string {
  return String(name || "U")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data as { error?: string }).error || `Permintaan gagal (${res.status})`) as Error & {
      status?: number;
      fieldErrors?: Record<string, string>;
      conflict?: unknown;
      requiresConfig?: boolean;
    };
    err.status = res.status;
    err.fieldErrors = (data as { fieldErrors?: Record<string, string> }).fieldErrors;
    err.conflict = (data as { conflict?: unknown }).conflict;
    err.requiresConfig = (data as { requiresConfig?: boolean }).requiresConfig;
    throw err;
  }
  return data as T;
}
