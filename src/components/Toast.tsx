"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { cn } from "@/lib/format";

interface ToastItem {
  id: number;
  message: string;
  tone: "success" | "error" | "info";
}

interface ToastContextValue {
  showToast: (message: string, tone?: ToastItem["tone"]) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message: string, tone: ToastItem["tone"] = "success") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-4 top-[78px] z-[70] mx-auto flex max-w-sm flex-col gap-2.5 md:inset-x-auto md:top-auto md:right-6 md:bottom-6 md:mx-0 md:w-full"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === "error" ? "alert" : "status"}
            className={cn(
              "animate-toast-in pointer-events-auto relative overflow-hidden rounded-xl px-4 py-3 pr-9 text-[13px] font-medium text-white shadow-xl",
              t.tone === "success" && "bg-purple",
              t.tone === "error" && "bg-red-700",
              t.tone === "info" && "bg-ink"
            )}
          >
            <div className="flex items-start gap-2.5">
              {t.tone === "success" && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-mango" />}
              {t.tone === "error" && <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-100" />}
              {t.tone === "info" && <Info className="mt-0.5 h-4 w-4 shrink-0 text-mango" />}
              <span className="leading-snug">{t.message}</span>
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Tutup notifikasi"
              className="absolute top-2.5 right-2.5 rounded-md p-1 text-white/75 transition hover:bg-white/15 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
            <span
              className={cn(
                "animate-toast-progress absolute inset-x-0 bottom-0 h-[3px]",
                t.tone === "error" ? "bg-white/60" : "bg-mango"
              )}
            />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}
