"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { apiFetch } from "@/lib/format";
import type { Visibility } from "@/lib/types";
import { AppShell } from "@/components/AppShell";
import { useToast } from "@/components/Toast";
import { Button, Card, FieldError, Input, Textarea } from "@/components/ui";

export default function NewProjectPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("Private");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setNameError("Yuk isi nama project minimal 2 karakter (contoh: Open PO Kue Lebaran).");
      return;
    }
    setNameError(null);
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ id: string }>("/api/projects", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          visibility,
        }),
      });
      showToast(`Mantap! Project "${name.trim()}" sudah jadi.`);
      router.push(`/projects/${res.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Waduh, gagal membuat project. Coba lagi ya.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell
      title="Buat Project Baru"
      subtitle="Bikin wadah buat ngumpulin beberapa batch Open PO dalam satu tempat."
      backHref="/dashboard"
      hideBottomNav
    >
      <form onSubmit={handleSubmit} className="animate-fade-up mx-auto w-full max-w-2xl space-y-5" noValidate>
        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <Card className="space-y-4">
          <div>
            <label htmlFor="proj-name" className="mb-1.5 block text-[13px] font-semibold text-ink">
              Nama Project <span className="text-red-700">*</span>
            </label>
            <Input
              id="proj-name"
              placeholder="Contoh: Fundraising ROTG Donuts"
              value={name}
              hasError={Boolean(nameError)}
              onChange={(e) => {
                setName(e.target.value);
                if (nameError) setNameError(null);
              }}
            />
            <FieldError message={nameError} />
          </div>

          <div>
            <label htmlFor="proj-desc" className="mb-1.5 block text-[13px] font-semibold text-ink">
              Catatan Singkat
            </label>
            <Textarea
              id="proj-desc"
              placeholder="Ceritain sedikit tentang project atau kegiatan jualannya (opsional)..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <span className="block text-[13px] font-semibold text-ink">Siapa yang Bisa Lihat?</span>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {(
                [
                  { v: "Private", d: "Hanya pemilik & anggota" },
                  { v: "Restricted", d: "Pengguna yang ditentukan" },
                  { v: "Public", d: "Siapa saja dapat melihat" },
                ] as { v: Visibility; d: string }[]
              ).map((opt) => (
                <label
                  key={opt.v}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition ${
                    visibility === opt.v
                      ? "border-purple bg-purple-soft"
                      : "border-mint-border bg-white hover:border-purple-border"
                  }`}
                >
                  <input
                    type="radio"
                    name="visibility"
                    value={opt.v}
                    checked={visibility === opt.v}
                    onChange={() => setVisibility(opt.v)}
                    className="mt-0.5 h-4 w-4 accent-purple"
                  />
                  <span>
                    <span className="block text-xs font-bold text-ink">{opt.v}</span>
                    <span className="block text-[11px] text-ink-secondary">{opt.d}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        </Card>

        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <Button type="button" variant="outline" onClick={() => router.push("/dashboard")}>
            Batal
          </Button>
          <Button type="submit" variant="primary" size="lg" disabled={submitting}>
            {submitting ? "Menyimpan..." : "Buat Project"}
          </Button>
        </div>
      </form>
    </AppShell>
  );
}
