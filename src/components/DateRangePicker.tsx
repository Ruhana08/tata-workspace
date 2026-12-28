"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { cn } from "@/lib/format";
import { FieldError, Input } from "./ui";

const MONTHS_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const WEEKDAYS_ID = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

export interface UsedDateRange {
  startDate: string | null;
  endDate: string | null;
  label?: string;
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function toIso(d: Date) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseIso(s: string | null | undefined): Date | null {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

function isoToDisplay(iso: string | null | undefined) {
  const d = parseIso(iso);
  if (!d) return "";
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function displayToIso(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return toIso(d);
}

function formatShort(iso: string) {
  const d = parseIso(iso);
  if (!d) return iso;
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

function diffDaysInclusive(startIso: string, endIso: string) {
  const a = parseIso(startIso);
  const b = parseIso(endIso);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24)) + 1;
}

export function DateRangePicker({
  startDate,
  endDate,
  onChange,
  usedRanges = [],
  startError,
  endError,
}: {
  startDate: string;
  endDate: string;
  onChange: (start: string, end: string) => void;
  usedRanges?: UsedDateRange[];
  startError?: string | null;
  endError?: string | null;
}) {
  const initialRef = parseIso(startDate) ?? new Date();
  const [viewYear, setViewYear] = useState(initialRef.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialRef.getMonth());
  const [hoverIso, setHoverIso] = useState<string | null>(null);

  const [startText, setStartText] = useState(isoToDisplay(startDate));
  const [endText, setEndText] = useState(isoToDisplay(endDate));
  const [localStartErr, setLocalStartErr] = useState<string | null>(null);
  const [localEndErr, setLocalEndErr] = useState<string | null>(null);

  useEffect(() => {
    setStartText(isoToDisplay(startDate));
    setLocalStartErr(null);
  }, [startDate]);

  useEffect(() => {
    setEndText(isoToDisplay(endDate));
    setLocalEndErr(null);
  }, [endDate]);

  // Build map of "Sudah Terpakai" dates -> labels
  const usedMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const r of usedRanges) {
      const a = parseIso(r.startDate);
      const b = parseIso(r.endDate ?? r.startDate);
      if (!a || !b) continue;
      const cur = new Date(a.getTime());
      const limit = b.getTime() >= a.getTime() ? b : a;
      let guard = 0;
      while (cur.getTime() <= limit.getTime() && guard < 366) {
        const key = toIso(cur);
        const list = map.get(key) ?? [];
        if (r.label) list.push(r.label);
        map.set(key, list);
        cur.setDate(cur.getDate() + 1);
        guard++;
      }
    }
    return map;
  }, [usedRanges]);

  // Build 6-week Monday-first grid for current viewMonth
  const cells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstOfMonth.getDay() + 6) % 7; // Monday = 0
    const gridStart = new Date(viewYear, viewMonth, 1 - startOffset);
    const list: { date: Date; iso: string; inMonth: boolean }[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      list.push({ date: d, iso: toIso(d), inMonth: d.getMonth() === viewMonth });
    }
    return list;
  }, [viewYear, viewMonth]);

  const activeStart = startDate || "";
  const previewEnd = endDate || (activeStart && hoverIso ? hoverIso : "");
  let rangeStart = activeStart;
  let rangeEnd = previewEnd;
  if (rangeStart && rangeEnd && rangeEnd < rangeStart) {
    rangeStart = previewEnd;
    rangeEnd = activeStart;
  }

  const handleDayClick = (iso: string) => {
    if (!startDate || (startDate && endDate)) {
      onChange(iso, "");
    } else if (iso < startDate) {
      onChange(iso, startDate);
    } else {
      onChange(startDate, iso);
    }
    const clicked = parseIso(iso);
    if (clicked && (clicked.getMonth() !== viewMonth || clicked.getFullYear() !== viewYear)) {
      setViewYear(clicked.getFullYear());
      setViewMonth(clicked.getMonth());
    }
  };

  const handleManualInput = (which: "start" | "end", value: string) => {
    if (which === "start") {
      setStartText(value);
      if (!value.trim()) {
        setLocalStartErr(null);
        onChange("", endDate);
        return;
      }
      const parsed = displayToIso(value);
      if (parsed) {
        setLocalStartErr(null);
        onChange(parsed, endDate && endDate < parsed ? parsed : endDate);
        const d = parseIso(parsed);
        if (d) {
          setViewYear(d.getFullYear());
          setViewMonth(d.getMonth());
        }
      } else if (value.trim().length >= 10) {
        setLocalStartErr("Format tanggal harus DD/MM/YYYY (contoh: 28/12/2026).");
      }
    } else {
      setEndText(value);
      if (!value.trim()) {
        setLocalEndErr(null);
        onChange(startDate, "");
        return;
      }
      const parsed = displayToIso(value);
      if (parsed) {
        if (startDate && parsed < startDate) {
          setLocalEndErr("Tanggal selesai nggak boleh lebih awal dari tanggal mulai.");
        } else {
          setLocalEndErr(null);
          onChange(startDate, parsed);
        }
      } else if (value.trim().length >= 10) {
        setLocalEndErr("Format tanggal harus DD/MM/YYYY (contoh: 05/01/2027).");
      }
    }
  };

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const shownStartErr = startError || localStartErr;
  const shownEndErr = endError || localEndErr;
  const duration = startDate && endDate && endDate >= startDate ? diffDaysInclusive(startDate, endDate) : 0;

  return (
    <div className="space-y-3">
      {/* Side-by-side manual DD/MM/YYYY inputs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold text-ink">
            Tanggal Mulai <span className="font-normal text-ink-muted">(DD/MM/YYYY)</span>
          </label>
          <Input
            placeholder="28/12/2026"
            value={startText}
            hasError={Boolean(shownStartErr)}
            onChange={(e) => handleManualInput("start", e.target.value)}
            maxLength={10}
          />
          <FieldError message={shownStartErr} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-ink">
            Tanggal Selesai <span className="font-normal text-ink-muted">(DD/MM/YYYY)</span>
          </label>
          <Input
            placeholder="10/01/2027"
            value={endText}
            hasError={Boolean(shownEndErr)}
            onChange={(e) => handleManualInput("end", e.target.value)}
            maxLength={10}
          />
          <FieldError message={shownEndErr} />
        </div>
      </div>

      {/* Header + Legend matching reference screenshot */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <span className="text-xs font-bold text-ink">Pilih Rentang Tanggal di Kalender</span>
        <div className="flex items-center gap-3 text-[11.5px] font-medium text-ink-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-purple" />
            Dipilih
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-rose-300 bg-rose-100" />
            Sudah Terpakai
          </span>
        </div>
      </div>

      {/* Inline Calendar Card */}
      <div className="rounded-2xl border border-mint-border bg-white p-3.5 shadow-xs">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={prevMonth}
            aria-label="Bulan sebelumnya"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary transition hover:bg-purple-soft hover:text-purple active:scale-95"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-1.5">
            <select
              aria-label="Pilih bulan"
              value={viewMonth}
              onChange={(e) => setViewMonth(Number(e.target.value))}
              className="cursor-pointer rounded-lg px-1.5 py-1 text-sm font-bold text-ink transition hover:bg-purple-soft hover:text-purple focus:outline-none focus:ring-2 focus:ring-purple/20"
            >
              {MONTHS_ID.map((m, i) => (
                <option key={m} value={i}>
                  {m}
                </option>
              ))}
            </select>
            <span className="text-sm font-bold text-ink">{viewYear}</span>
          </div>

          <button
            type="button"
            onClick={nextMonth}
            aria-label="Bulan berikutnya"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary transition hover:bg-purple-soft hover:text-purple active:scale-95"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Weekdays */}
        <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-bold text-ink-muted">
          {WEEKDAYS_ID.map((w) => (
            <div key={w} className="py-1">
              {w}
            </div>
          ))}
        </div>

        {/* Days Grid */}
        <div
          className="grid grid-cols-7 gap-y-1"
          onMouseLeave={() => setHoverIso(null)}
        >
          {cells.map((cell) => {
            const isStart = Boolean(rangeStart && cell.iso === rangeStart);
            const isEnd = Boolean(rangeEnd && cell.iso === rangeEnd);
            const isEndpoint = isStart || isEnd;
            const inRange = Boolean(rangeStart && rangeEnd && cell.iso > rangeStart && cell.iso < rangeEnd);
            const usedLabels = usedMap.get(cell.iso);
            const isUsed = Boolean(usedLabels && usedLabels.length > 0);
            const tooltip = isUsed
              ? `Sudah dipakai: ${usedLabels?.join(", ") || "Batch lain"}`
              : undefined;

            return (
              <div
                key={cell.iso}
                className={cn(
                  "relative flex h-9 items-center justify-center transition-colors",
                  inRange && "bg-purple-soft",
                  isStart && rangeEnd && rangeStart !== rangeEnd && "rounded-l-full bg-purple-soft",
                  isEnd && rangeStart && rangeStart !== rangeEnd && "rounded-r-full bg-purple-soft"
                )}
              >
                <button
                  type="button"
                  title={tooltip}
                  onMouseEnter={() => {
                    if (startDate && !endDate) setHoverIso(cell.iso);
                  }}
                  onClick={() => handleDayClick(cell.iso)}
                  className={cn(
                    "relative flex h-8.5 w-8.5 items-center justify-center rounded-full text-xs font-semibold transition-all duration-150 active:scale-90",
                    isEndpoint
                      ? "bg-purple text-white shadow-sm ring-2 ring-purple/20"
                      : isUsed
                      ? "border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                      : inRange
                      ? "text-purple hover:bg-purple/15"
                      : cell.inMonth
                      ? "text-ink hover:bg-mint-subtle"
                      : "text-slate-300 hover:bg-slate-100 hover:text-slate-500"
                  )}
                >
                  {cell.date.getDate()}
                </button>
              </div>
            );
          })}
        </div>

        {/* Bottom summary helper */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-mint-border pt-2.5 text-[11.5px]">
          <span className="text-ink-secondary">
            {startDate && endDate ? (
              <>
                Dipilih: <strong className="text-purple">{formatShort(startDate)}</strong> s/d{" "}
                <strong className="text-purple">{formatShort(endDate)}</strong>{" "}
                <span className="font-semibold text-ink">({duration} hari)</span>
              </>
            ) : startDate ? (
              <>
                Mulai: <strong className="text-purple">{formatShort(startDate)}</strong> — klik tanggal selesai ya.
              </>
            ) : (
              "Klik tanggal mulai, lalu klik tanggal selesai."
            )}
          </span>
          {(startDate || endDate) && (
            <button
              type="button"
              onClick={() => onChange("", "")}
              className="inline-flex items-center gap-1 font-semibold text-ink-muted transition hover:text-red-700"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
