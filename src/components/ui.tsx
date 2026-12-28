"use client";

import React from "react";
import { AlertCircle, X } from "lucide-react";
import { cn } from "@/lib/format";

/* Strict 60-30-10 Button Hierarchy:
   - primary: Mango (#FFA62B + dark ink)
   - secondary: Purple (#4C2A89 + white text)
   - outline: White + Mint border
   - outlinePurple: White + Purple border
   - ghost: Transparent
   - danger: Solid red (destructive only)
   - dangerOutline: White + soft red border
*/
export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "outline" | "outlinePurple" | "ghost" | "danger" | "dangerOutline";
  size?: "sm" | "md" | "lg" | "icon";
}) {
  const variants = {
    primary:
      "bg-mango text-mango-ink hover:bg-mango-hover shadow-[0_4px_12px_-3px_rgba(255,166,43,0.55)] hover:shadow-[0_6px_16px_-3px_rgba(255,166,43,0.65)]",
    secondary:
      "bg-purple text-white hover:bg-purple-hover shadow-[0_4px_12px_-4px_rgba(76,42,137,0.45)] hover:shadow-[0_6px_16px_-4px_rgba(76,42,137,0.55)]",
    outline: "bg-white border border-mint-border text-ink hover:border-purple hover:text-purple hover:bg-purple-soft",
    outlinePurple: "bg-white border border-purple-border text-purple hover:bg-purple-soft hover:border-purple",
    ghost: "bg-transparent text-ink-body hover:bg-mint-subtle hover:text-ink",
    danger: "bg-red-700 text-white hover:bg-red-800 shadow-[0_4px_12px_-4px_rgba(185,28,28,0.4)]",
    dangerOutline: "bg-white border border-red-200 text-red-800 hover:bg-red-50 hover:border-red-300",
  };
  const sizes = {
    sm: "min-h-[32px] px-2.5 text-xs rounded-lg gap-1.5",
    md: "min-h-[36px] px-3.5 text-[13px] rounded-[10px] gap-1.5",
    lg: "min-h-[42px] px-4.5 text-[13.5px] rounded-[10px] gap-2",
    icon: "h-8.5 w-8.5 p-0 rounded-[9px]",
  };

  return (
    <button
      {...props}
      className={cn(
        "inline-flex items-center justify-center font-semibold whitespace-nowrap transition-all duration-150 ease-out hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:active:scale-100",
        variants[variant],
        sizes[size],
        className
      )}
    />
  );
}

export function Badge({
  tone = "purple",
  className,
  children,
}: {
  tone?: "purple" | "mango" | "mint" | "success" | "warning" | "danger" | "neutral";
  className?: string;
  children: React.ReactNode;
}) {
  const tones = {
    purple: "bg-purple-soft text-purple",
    mango: "bg-mango-soft text-[#8A4B00] border border-mango-border",
    mint: "bg-mint-subtle text-ink border border-mint-border",
    success: "bg-green-100 text-green-800",
    warning: "bg-amber-100 text-amber-800",
    danger: "bg-red-100 text-red-800",
    neutral: "bg-slate-100 text-slate-700",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold leading-none whitespace-nowrap",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function statusBadgeTone(value: string): "success" | "warning" | "danger" | "purple" | "neutral" {
  const lower = value.toLowerCase();
  if (["lunas", "aman", "baik", "tersedia", "selesai"].some((k) => lower.includes(k))) return "success";
  if (["belum", "menunggu", "restok", "menipis", "perlu", "ditinjau", "baru"].some((k) => lower.includes(k))) return "warning";
  if (["habis", "gagal", "batal", "ditolak", "rusak"].some((k) => lower.includes(k))) return "danger";
  return "purple";
}

export function FieldError({ message, id }: { message?: string | null; id?: string }) {
  if (!message) return null;
  return (
    <p
      id={id}
      role="alert"
      className="animate-shake mt-1 flex items-center gap-1.5 text-[12px] font-medium text-red-700"
    >
      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
      <span>{message}</span>
    </p>
  );
}

export function Input({ className, hasError, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { hasError?: boolean }) {
  return (
    <input
      aria-invalid={hasError || undefined}
      {...props}
      className={cn(
        "w-full min-h-[38px] rounded-[9px] border bg-white px-3 py-1.5 text-[13px] text-ink placeholder:text-slate-400 transition-all duration-150",
        hasError
          ? "border-red-500 bg-red-50/40 focus:border-red-600 focus:outline-none focus:ring-3 focus:ring-red-200/70"
          : "border-mint-border hover:border-mint-border-strong focus:border-purple focus:outline-none focus:ring-3 focus:ring-purple/15",
        className
      )}
    />
  );
}

export function Textarea({ className, hasError, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { hasError?: boolean }) {
  return (
    <textarea
      aria-invalid={hasError || undefined}
      {...props}
      className={cn(
        "w-full min-h-[84px] rounded-[9px] border bg-white px-3 py-2 text-[13px] text-ink placeholder:text-slate-400 transition-all duration-150 resize-y",
        hasError
          ? "border-red-500 bg-red-50/40 focus:border-red-600 focus:outline-none focus:ring-3 focus:ring-red-200/70"
          : "border-mint-border hover:border-mint-border-strong focus:border-purple focus:outline-none focus:ring-3 focus:ring-purple/15",
        className
      )}
    />
  );
}

export function Select({ className, hasError, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { hasError?: boolean }) {
  return (
    <select
      aria-invalid={hasError || undefined}
      {...props}
      className={cn(
        "cdw-select min-h-[38px] rounded-[9px] border bg-white pl-3 py-1.5 text-[13px] text-ink transition-all duration-150 cursor-pointer",
        hasError
          ? "border-red-500 bg-red-50/40 focus:border-red-600 focus:outline-none focus:ring-3 focus:ring-red-200/70"
          : "border-mint-border hover:border-mint-border-strong focus:border-purple focus:outline-none focus:ring-3 focus:ring-purple/15",
        className
      )}
    />
  );
}

export function Card({
  className,
  interactive = false,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      {...props}
      className={cn(
        "rounded-2xl border border-mint-border bg-white p-4 shadow-xs min-w-0",
        interactive && "cdw-card-interactive cursor-pointer",
        className
      )}
    >
      {children}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  wide,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[3px] transition-opacity"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={cn(
          "animate-modal-in flex max-h-[calc(100vh-2rem)] w-full flex-col overflow-hidden rounded-2xl border border-mint-border bg-white shadow-2xl",
          wide ? "max-w-2xl" : "max-w-lg"
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-mint-border px-5 py-4">
          <h2 className="text-[17px] font-extrabold tracking-tight text-purple">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary transition-all duration-150 hover:bg-mint-subtle hover:text-ink active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-mint-border bg-mint-soft px-5 py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Hapus",
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-sm leading-relaxed text-ink-body">{message}</p>
    </Modal>
  );
}
