"use client";

import React, { useState } from "react";
import { Star } from "lucide-react";
import { apiFetch } from "@/lib/format";
import { AppShell } from "@/components/AppShell";
import { useToast } from "@/components/Toast";
import { Button, Card, Input, Select, Textarea } from "@/components/ui";

export default function FeedbackPage() {
  const { showToast } = useToast();

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [revLoading, setRevLoading] = useState(false);

  const [category, setCategory] = useState("Kendala Teknis / Bug");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [repLoading, setRepLoading] = useState(false);

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setRevLoading(true);
    try {
      await apiFetch("/api/reviews", {
        method: "POST",
        body: JSON.stringify({ rating, comment }),
      });
      setComment("");
      showToast("Terima kasih! Ulasan Anda berhasil tersimpan.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal mengirim ulasan.", "error");
    } finally {
      setRevLoading(false);
    }
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setRepLoading(true);
    try {
      await apiFetch("/api/reports", {
        method: "POST",
        body: JSON.stringify({ category, subject, message }),
      });
      setSubject("");
      setMessage("");
      showToast("Laporan Anda berhasil dikirim ke Platform Owner.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Gagal mengirim laporan.", "error");
    } finally {
      setRepLoading(false);
    }
  };

  return (
    <AppShell
      title="Review & Contact Form"
      subtitle="Kirim masukan, rating, atau laporkan kendala langsung ke Platform Owner."
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="space-y-4">
          <div>
            <h2 className="text-base font-bold text-ink">Beri Ulasan &amp; Rating</h2>
            <p className="text-xs text-ink-secondary">Pilih rating bintang 1–5 dan tulis masukan Anda.</p>
          </div>

          <form onSubmit={submitReview} className="space-y-4">
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-label={`Beri ${n} bintang`}
                  onClick={() => setRating(n)}
                  className={`flex h-10 w-10 items-center justify-center rounded-xl border transition ${
                    n <= rating
                      ? "border-mango-border bg-mango-soft text-amber-600"
                      : "border-mint-border bg-white text-slate-300"
                  }`}
                >
                  <Star className="h-5 w-5 fill-current" />
                </button>
              ))}
              <span className="ml-2 text-sm font-bold text-ink">{rating} / 5</span>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="rev-comment" className="block text-[13px] font-semibold text-ink">
                Komentar &amp; Saran
              </label>
              <Textarea
                id="rev-comment"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Ceritakan pengalaman Anda mengelola Open PO di sini..."
              />
            </div>

            <Button type="submit" variant="primary" className="w-full" disabled={revLoading}>
              {revLoading ? "Mengirim..." : "Kirim Ulasan"}
            </Button>
          </form>
        </Card>

        <Card id="contact" className="space-y-4">
          <div>
            <h2 className="text-base font-bold text-ink">Contact Form</h2>
            <p className="text-xs text-ink-secondary">Laporkan bug, kendala akses, atau pertanyaan lainnya.</p>
          </div>

          <form onSubmit={submitReport} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="rep-cat" className="block text-[13px] font-semibold text-ink">Kategori *</label>
              <Select id="rep-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="w-full">
                <option value="Kendala Teknis / Bug">Kendala Teknis / Bug</option>
                <option value="Masalah Akses & Role">Masalah Akses &amp; Role</option>
                <option value="Pertanyaan Umum">Pertanyaan Umum</option>
                <option value="Saran Fitur">Saran Fitur</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rep-sub" className="block text-[13px] font-semibold text-ink">Subjek *</label>
              <Input id="rep-sub" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Contoh: Gagal impor file XLSX" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rep-msg" className="block text-[13px] font-semibold text-ink">Detail Pesan *</label>
              <Textarea id="rep-msg" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Jelaskan kendala yang Anda alami..." />
            </div>
            <Button type="submit" variant="secondary" className="w-full" disabled={repLoading}>
              {repLoading ? "Mengirim..." : "Kirim Laporan"}
            </Button>
          </form>
        </Card>
      </div>
    </AppShell>
  );
}
